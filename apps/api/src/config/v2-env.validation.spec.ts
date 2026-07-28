import { validateV2Env } from './v2-env.validation';

describe('validateV2Env', () => {
  it('keeps Apple automation disabled while enabling the isolated exchange-rate scheduler', () => {
    const env = validateV2Env({
      NODE_ENV: 'development',
      FIRST_RELEASE_MODE: 'full_auto',
      APPLE_OFFICIAL_PRICE_POLL_ENABLED: 'true',
      APPLE_OFFICIAL_PRICE_POLL_RUN_ON_STARTUP: 'true',
      APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED: 'true',
      APPLE_WEB_CHECK_PROCESS_ROLE: 'dedicated_worker',
      APPLE_WEB_CHECK_WORKER_ENABLED: 'true',
      APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP: 'true',
      APPLE_ACTION_WORKER_DISABLED: 'false',
      ID_BUSINESS_V2_APPLE_WORKER_ENABLED: 'true',
      ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP: 'true',
      ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED: 'true',
      APPLE_BALANCE_WORKER_DISABLED: 'false',
      APPLE_GIFT_CARD_OCR_ENABLED: 'true'
    });

    expect(env).toMatchObject({
      FIRST_RELEASE_MODE: 'semi_auto',
      APPLE_OFFICIAL_PRICE_POLL_ENABLED: 'false',
      APPLE_OFFICIAL_PRICE_POLL_RUN_ON_STARTUP: 'false',
      APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED: 'false',
      APPLE_WEB_CHECK_PROCESS_ROLE: 'api',
      APPLE_WEB_CHECK_WORKER_ENABLED: 'false',
      APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP: 'false',
      APPLE_ACTION_WORKER_DISABLED: 'true',
      ID_BUSINESS_V2_APPLE_WORKER_ENABLED: 'false',
      ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP: 'false',
      ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED: 'true',
      ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP: 'false',
      ID_BUSINESS_V2_FREE_MANUAL_MODE: 'false',
      APPLE_BALANCE_WORKER_DISABLED: 'true',
      APPLE_GIFT_CARD_OCR_ENABLED: 'false'
    });
  });

  it.each([
    [
      '旧 Supabase 项目',
      {
        DATABASE_URL: 'postgresql://postgres:password@db.uperydhdwgzvakyskask.supabase.co/postgres'
      }
    ],
    ['旧 damatong.net 域名', { CORS_ORIGIN: 'https://mrx-api-bfccd96d.damatong.net' }],
    ['旧 AWS 服务器', { VITE_DEV_API_PROXY_TARGET: 'http://13.214.152.29:3000' }]
  ])('rejects %s from the independent V2 runtime', (_label, legacyEnv) => {
    expect(() =>
      validateV2Env({
        NODE_ENV: 'development',
        ...legacyEnv
      })
    ).toThrow('V2 禁止连接旧系统');
  });

  it('allows a future independent Supabase project', () => {
    expect(() =>
      validateV2Env({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://postgres:password@db.new-v2-project.supabase.co/postgres'
      })
    ).not.toThrow();
  });
});
