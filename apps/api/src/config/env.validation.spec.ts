import { validateEnv } from './env.validation';

const productionSafeEnv = {
  NODE_ENV: 'production',
  APP_PUBLIC_URL: 'https://app.mitce.net',
  CORS_ORIGIN: 'https://admin.mitce.net',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/apple_business',
  JWT_SECRET: 'production-jwt-secret',
  FIELD_ENCRYPTION_KEY: 'production-field-encryption-key',
  HASH_SECRET: 'production-hash-secret',
  FIRST_RELEASE_MODE: 'semi_auto'
};

const productionFullAutoEnv = {
  ...productionSafeEnv,
  FIRST_RELEASE_MODE: 'full_auto',
  APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED: 'false',
  APPLE_WEB_CHECK_WORKER_ENABLED: 'true',
  APPLE_WEB_CHECK_GATEWAY_REGIONS: 'US',
  APPLE_WEB_CHECK_SING_BOX_API_URL: 'http://127.0.0.1:9090',
  APPLE_ACTION_WORKER_COMMAND: 'node',
  APPLE_ACTION_WORKER_ARGS: '["scripts/apple-action-worker.mjs"]',
  ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE: '25',
  ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT: '15',
  APPLE_BALANCE_WORKER_COMMAND: 'node',
  APPLE_BALANCE_WORKER_ARGS: '["scripts/apple-account-balance-worker.mjs"]'
};

describe('validateEnv', () => {
  it('defaults FIRST_RELEASE_MODE to semi_auto outside production', () => {
    expect(validateEnv({ NODE_ENV: 'development' }).FIRST_RELEASE_MODE).toBe('semi_auto');
  });

  it('defaults legacy business routes to read-only and validates the freeze timestamp', () => {
    expect(validateEnv({ NODE_ENV: 'development' }).LEGACY_BUSINESS_READ_ONLY).toBe('true');
    expect(
      validateEnv({
        NODE_ENV: 'development',
        LEGACY_BUSINESS_READ_ONLY: 'false',
        LEGACY_BUSINESS_FROZEN_AT: '2026-07-26T21:45:00.000Z'
      }).LEGACY_BUSINESS_READ_ONLY
    ).toBe('false');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        LEGACY_BUSINESS_READ_ONLY: 'yes'
      })
    ).toThrow('LEGACY_BUSINESS_READ_ONLY must be true or false');
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        LEGACY_BUSINESS_FROZEN_AT: 'not-a-date'
      })
    ).toThrow('LEGACY_BUSINESS_FROZEN_AT must be a valid ISO date-time');
  });

  it('enables Apple web check worker defaults unless explicitly disabled', () => {
    const env = validateEnv({ NODE_ENV: 'development' });

    expect(env.APPLE_WEB_CHECK_WORKER_ENABLED).toBe('true');
    expect(env.APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED).toBe('false');
    expect(env.APPLE_WEB_CHECK_PROCESS_ROLE).toBe('api');
    expect(env.APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP).toBe('true');
    expect(env.APPLE_WEB_CHECK_HEADLESS).toBe('true');
    expect(env.APPLE_WEB_CHECK_SESSION_DIR).toBe('.runtime/apple-web-sessions');
    expect(env.APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS).toBe('300000');
    expect(env.APPLE_WEB_CHECK_SIGN_IN_URL).toBe('https://account.apple.com/sign-in');
  });

  it('enables built-in Apple action and balance worker defaults unless explicitly disabled', () => {
    const env = validateEnv({ NODE_ENV: 'development' });

    expect(env.APPLE_ACTION_WORKER_DISABLED).toBe('false');
    expect(env.APPLE_ACTION_WORKER_COMMAND).toBe('node');
    expect(env.APPLE_ACTION_WORKER_ARGS).toBe('["scripts/apple-action-worker.mjs"]');
    expect(env.APPLE_ACTION_WORKER_STRICT).toBe('false');
    expect(env.APPLE_ACTION_WORKER_SIGN_IN_URL).toBe('https://account.apple.com/sign-in');
    expect(env.APPLE_ACTION_WORKER_CHECK_RENEWAL_URL).toBe(
      'https://account.apple.com/account/manage'
    );
    expect(env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES).toBe('false');
    expect(env.APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON).toBe('');
    expect(env.APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON).toBe('');
    expect(env.ID_BUSINESS_V2_APPLE_WORKER_ENABLED).toBe('false');
    expect(env.ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS).toBe('15000');
    expect(env.ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP).toBe('true');
    expect(env.ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH).toBe('3');
    expect(env.ID_BUSINESS_V2_APPLE_WORKER_STALE_MS).toBe('600000');
    expect(env.ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE).toBe('');
    expect(env.ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT).toBe('');
    expect(env.ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED).toBe('true');
    expect(env.ID_BUSINESS_V2_EXCHANGE_RATE_INTERVAL_MS).toBe('900000');
    expect(env.ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP).toBe('true');
    expect(env.ID_BUSINESS_V2_EXCHANGE_RATE_STALE_MS).toBe('600000');
    expect(env.APPLE_BALANCE_WORKER_DISABLED).toBe('false');
    expect(env.APPLE_BALANCE_WORKER_COMMAND).toBe('node');
    expect(env.APPLE_BALANCE_WORKER_ARGS).toBe('["scripts/apple-account-balance-worker.mjs"]');
    expect(env.APPLE_BALANCE_WORKER_STRICT).toBe('false');
    expect(env.APPLE_BALANCE_WORKER_SIGN_IN_URL).toBe('https://account.apple.com/sign-in');
    expect(env.APPLE_BALANCE_WORKER_BALANCE_URL).toBe('https://account.apple.com/account/manage');
  });

  it('validates Apple web manual input TTL bounds', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS: '1000'
      })
    ).toThrow('APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS must be between 30000 and 900000');
  });

  it('validates Apple action worker command args and timeout', () => {
    expect(
      validateEnv({
        NODE_ENV: 'development',
        APPLE_ACTION_WORKER_ARGS: '["scripts/apple-action-worker.mjs"]',
        APPLE_ACTION_WORKER_TIMEOUT_MS: '120000'
      }).APPLE_ACTION_WORKER_TIMEOUT_MS
    ).toBe('120000');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_ACTION_WORKER_ARGS: '{"bad":true}'
      })
    ).toThrow('APPLE_ACTION_WORKER_ARGS must be a JSON string array');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_ACTION_WORKER_TIMEOUT_MS: '1000'
      })
    ).toThrow('APPLE_ACTION_WORKER_TIMEOUT_MS must be between 5000 and 600000');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_ACTION_WORKER_DISABLED: 'yes'
      })
    ).toThrow('APPLE_ACTION_WORKER_DISABLED must be true or false');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES: 'yes'
      })
    ).toThrow('APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES must be true or false');

    expect(
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE: '25',
        ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT: '12.5'
      })
    ).toMatchObject({
      ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE: '25',
      ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT: '12.5'
    });

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE: '0'
      })
    ).toThrow('ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE must be greater than 0');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT: '10.12345'
      })
    ).toThrow(
      'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT must be a positive amount with at most 4 decimal places'
    );

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON: '[]'
      })
    ).toThrow('APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON must be a JSON object');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON: '[]'
      })
    ).toThrow('APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON must be a JSON object');
  });

  it('validates V2 Apple worker loop options', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_APPLE_WORKER_ENABLED: 'yes'
      })
    ).toThrow('ID_BUSINESS_V2_APPLE_WORKER_ENABLED must be true or false');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS: '999'
      })
    ).toThrow('ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS must be between 1000 and 600000');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH: '21'
      })
    ).toThrow('ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH must be between 1 and 20');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_APPLE_WORKER_STALE_MS: '59999'
      })
    ).toThrow('ID_BUSINESS_V2_APPLE_WORKER_STALE_MS must be between 60000 and 86400000');
  });

  it('validates V2 exchange-rate automatic collection options', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED: 'yes'
      })
    ).toThrow('ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED must be true or false');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP: 'yes'
      })
    ).toThrow('ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP must be true or false');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_EXCHANGE_RATE_INTERVAL_MS: '59999'
      })
    ).toThrow('ID_BUSINESS_V2_EXCHANGE_RATE_INTERVAL_MS must be between 60000 and 86400000');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_EXCHANGE_RATE_STALE_MS: '3600001'
      })
    ).toThrow('ID_BUSINESS_V2_EXCHANGE_RATE_STALE_MS must be between 60000 and 3600000');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET: 'too-short'
      })
    ).toThrow('ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET must contain at least 32 characters');
  });

  it('validates Apple balance worker command args and timeout', () => {
    expect(
      validateEnv({
        NODE_ENV: 'development',
        APPLE_BALANCE_WORKER_ARGS: '["scripts/apple-balance-worker.mjs"]',
        APPLE_BALANCE_WORKER_TIMEOUT_MS: '120000',
        APPLE_BALANCE_WORKER_STRICT: 'true'
      }).APPLE_BALANCE_WORKER_TIMEOUT_MS
    ).toBe('120000');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_BALANCE_WORKER_ARGS: '{"bad":true}'
      })
    ).toThrow('APPLE_BALANCE_WORKER_ARGS must be a JSON string array');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_BALANCE_WORKER_TIMEOUT_MS: '1000'
      })
    ).toThrow('APPLE_BALANCE_WORKER_TIMEOUT_MS must be between 5000 and 600000');

    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        APPLE_BALANCE_WORKER_STRICT: 'yes'
      })
    ).toThrow('APPLE_BALANCE_WORKER_STRICT must be true or false');
  });

  it('keeps explicit Apple web check worker false overrides', () => {
    const env = validateEnv({
      NODE_ENV: 'development',
      APPLE_WEB_CHECK_WORKER_ENABLED: 'false',
      APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP: 'false'
    });

    expect(env.APPLE_WEB_CHECK_WORKER_ENABLED).toBe('false');
    expect(env.APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP).toBe('false');
  });

  it('requires FIRST_RELEASE_MODE in production', () => {
    const env: Record<string, string> = { ...productionSafeEnv };
    delete env.FIRST_RELEASE_MODE;

    expect(() => validateEnv(env)).toThrow('FIRST_RELEASE_MODE is required in production');
  });

  it('requires CORS_ORIGIN in production', () => {
    const env: Record<string, string> = { ...productionSafeEnv };
    delete env.CORS_ORIGIN;

    expect(() => validateEnv(env)).toThrow('CORS_ORIGIN is required in production');
  });

  it('rejects an invalid FIRST_RELEASE_MODE', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        CORS_ORIGIN: productionSafeEnv.CORS_ORIGIN,
        DATABASE_URL: productionSafeEnv.DATABASE_URL,
        JWT_SECRET: productionSafeEnv.JWT_SECRET,
        FIELD_ENCRYPTION_KEY: productionSafeEnv.FIELD_ENCRYPTION_KEY,
        HASH_SECRET: productionSafeEnv.HASH_SECRET,
        FIRST_RELEASE_MODE: 'manual'
      })
    ).toThrow('FIRST_RELEASE_MODE must be semi_auto or full_auto');
  });

  it('accepts explicit semi_auto release mode in production', () => {
    expect(validateEnv(productionSafeEnv).FIRST_RELEASE_MODE).toBe('semi_auto');
  });

  it('rejects placeholder or local-only public URLs in production', () => {
    const cases: Array<[string, string, string]> = [
      ['APP_PUBLIC_URL', 'http://app.mitce.net', 'APP_PUBLIC_URL must use https:// in production'],
      [
        'APP_PUBLIC_URL',
        'https://admin.example.net',
        'APP_PUBLIC_URL must be configured with a production-safe value'
      ],
      [
        'CORS_ORIGIN',
        'https://admin.example.org',
        'CORS_ORIGIN must be configured with a production-safe value'
      ],
      [
        'CORS_ORIGIN',
        'https://admin.vendor.test',
        'CORS_ORIGIN must be configured with a production-safe value'
      ],
      [
        'CORS_ORIGIN',
        'https://127.0.0.1',
        'CORS_ORIGIN must be configured with a production-safe value'
      ],
      [
        'CORS_ORIGIN',
        'https://[::1]',
        'CORS_ORIGIN must be configured with a production-safe value'
      ],
      [
        'CORS_ORIGIN',
        'https://your-domain.com',
        'CORS_ORIGIN must be configured with a production-safe value'
      ]
    ];

    for (const [key, value, message] of cases) {
      expect(() =>
        validateEnv({
          ...productionSafeEnv,
          [key]: value
        })
      ).toThrow(message);
    }
  });

  it('rejects broader placeholder secret values in production', () => {
    expect(() =>
      validateEnv({
        ...productionSafeEnv,
        JWT_SECRET: 'placeholder-jwt-secret-value'
      })
    ).toThrow('JWT_SECRET must be configured with a production-safe value');
  });

  it('requires Apple automation runtime gates in full_auto production mode', () => {
    expect(validateEnv(productionFullAutoEnv).FIRST_RELEASE_MODE).toBe('full_auto');

    const fullAutoWithoutExplicitWorkerCommands: Record<string, string> = {
      ...productionFullAutoEnv
    };
    delete fullAutoWithoutExplicitWorkerCommands.APPLE_ACTION_WORKER_COMMAND;
    delete fullAutoWithoutExplicitWorkerCommands.APPLE_ACTION_WORKER_ARGS;
    delete fullAutoWithoutExplicitWorkerCommands.APPLE_BALANCE_WORKER_COMMAND;
    delete fullAutoWithoutExplicitWorkerCommands.APPLE_BALANCE_WORKER_ARGS;
    const env = validateEnv(fullAutoWithoutExplicitWorkerCommands);
    expect(env.APPLE_ACTION_WORKER_COMMAND).toBe('node');
    expect(env.APPLE_ACTION_WORKER_ARGS).toBe('["scripts/apple-action-worker.mjs"]');
    expect(env.APPLE_BALANCE_WORKER_COMMAND).toBe('node');
    expect(env.APPLE_BALANCE_WORKER_ARGS).toBe('["scripts/apple-account-balance-worker.mjs"]');

    expect(() =>
      validateEnv({
        ...productionFullAutoEnv,
        APPLE_ACTION_WORKER_DISABLED: 'true'
      })
    ).toThrow('FIRST_RELEASE_MODE=full_auto requires APPLE_ACTION_WORKER_DISABLED=false');

    expect(() =>
      validateEnv({
        ...productionFullAutoEnv,
        APPLE_BALANCE_WORKER_DISABLED: 'true'
      })
    ).toThrow('FIRST_RELEASE_MODE=full_auto requires APPLE_BALANCE_WORKER_DISABLED=false');

    expect(() =>
      validateEnv({
        ...productionFullAutoEnv,
        APPLE_WEB_CHECK_WORKER_ENABLED: 'false',
        APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED: 'false'
      })
    ).toThrow(
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_WORKER_ENABLED=true or APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true'
    );

    expect(() =>
      validateEnv({
        ...productionFullAutoEnv,
        APPLE_WEB_CHECK_PROXY_SERVER: '',
        APPLE_WEB_CHECK_SING_BOX_API_URL: ''
      })
    ).toThrow(
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_PROXY_SERVER or APPLE_WEB_CHECK_SING_BOX_API_URL'
    );
  });

  it('rejects unsafe smoke input directories in production', () => {
    expect(
      validateEnv({
        ...productionFullAutoEnv,
        FULL_AUTOMATION_SMOKE_INPUT_DIR: '/secure'
      }).FULL_AUTOMATION_SMOKE_INPUT_DIR
    ).toBe('/secure');

    expect(() =>
      validateEnv({
        ...productionFullAutoEnv,
        FULL_AUTOMATION_SMOKE_INPUT_DIR: 'tmp/secure-smoke-inputs'
      })
    ).toThrow(
      'FULL_AUTOMATION_SMOKE_INPUT_DIR must be an absolute secure directory path in production'
    );

    expect(() =>
      validateEnv({
        ...productionFullAutoEnv,
        FULL_AUTOMATION_SMOKE_INPUT_DIR: `${process.cwd()}/tmp/secure-smoke-inputs`
      })
    ).toThrow('FULL_AUTOMATION_SMOKE_INPUT_DIR must live outside the application repository');

    expect(() =>
      validateEnv({
        ...productionFullAutoEnv,
        FULL_AUTOMATION_SMOKE_INPUT_DIR: '/tmp/apple-business-smoke-inputs'
      })
    ).toThrow('FULL_AUTOMATION_SMOKE_INPUT_DIR must not use a temporary directory in production');
  });

  it('rejects non-Apple official URLs for Apple automation pages', () => {
    const cases: Array<[string, string]> = [
      ['APPLE_WEB_CHECK_SIGN_IN_URL', 'https://example.com/sign-in'],
      ['APPLE_ACTION_WORKER_SIGN_IN_URL', 'http://account.apple.com/sign-in'],
      ['APPLE_ACTION_WORKER_CHECK_RENEWAL_URL', 'https://example.net/account/manage'],
      ['APPLE_BALANCE_WORKER_SIGN_IN_URL', 'https://accounts.example.com/sign-in'],
      ['APPLE_BALANCE_WORKER_BALANCE_URL', 'https://not-apple.test/account/manage'],
      ['APPLE_GIFT_CARD_BALANCE_QUERY_URL', 'https://example.com/giftcard/balance']
    ];

    for (const [key, value] of cases) {
      expect(() =>
        validateEnv({
          ...productionFullAutoEnv,
          [key]: value
        })
      ).toThrow(`${key} must point to an Apple official HTTPS URL`);
    }
  });

  it('allows full_auto API instances to disable local Apple web consumption when a dedicated worker is declared', () => {
    const env = validateEnv({
      ...productionFullAutoEnv,
      APPLE_WEB_CHECK_WORKER_ENABLED: 'false',
      APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED: 'true'
    });

    expect(env.FIRST_RELEASE_MODE).toBe('full_auto');
    expect(env.APPLE_WEB_CHECK_WORKER_ENABLED).toBe('false');
    expect(env.APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED).toBe('true');
  });

  it('requires a dedicated worker role when full_auto dedicated mode consumes locally', () => {
    expect(() =>
      validateEnv({
        ...productionFullAutoEnv,
        APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED: 'true',
        APPLE_WEB_CHECK_WORKER_ENABLED: 'true'
      })
    ).toThrow(
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true with APPLE_WEB_CHECK_WORKER_ENABLED=true requires APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker'
    );

    const env = validateEnv({
      ...productionFullAutoEnv,
      APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED: 'true',
      APPLE_WEB_CHECK_WORKER_ENABLED: 'true',
      APPLE_WEB_CHECK_PROCESS_ROLE: 'dedicated_worker'
    });

    expect(env.APPLE_WEB_CHECK_PROCESS_ROLE).toBe('dedicated_worker');
  });
});
