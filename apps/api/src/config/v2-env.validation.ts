import { validateEnv } from './env.validation';

type V2RawEnv = Parameters<typeof validateEnv>[0];

const MANUAL_V2_ENV = {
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
  ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED: 'false',
  ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP: 'false',
  ID_BUSINESS_V2_FREE_MANUAL_MODE: 'true',
  APPLE_BALANCE_WORKER_DISABLED: 'true',
  APPLE_GIFT_CARD_OCR_ENABLED: 'false'
} as const;

const LEGACY_RUNTIME_MARKERS = [
  { label: '旧 Supabase 项目', pattern: /uperydhdwgzvakyskask/i },
  { label: '旧 damatong.net 域名', pattern: /damatong\.net/i },
  { label: '旧 AWS 服务器', pattern: /13\.214\.152\.29/ }
] as const;

export function validateV2Env(config: V2RawEnv) {
  assertNoLegacyRuntimeConnection(config);

  return validateEnv({
    ...config,
    ...MANUAL_V2_ENV
  });
}

function assertNoLegacyRuntimeConnection(config: V2RawEnv) {
  for (const [key, rawValue] of Object.entries(config)) {
    if (typeof rawValue !== 'string' || !rawValue.trim()) continue;

    const marker = LEGACY_RUNTIME_MARKERS.find(({ pattern }) => pattern.test(rawValue));
    if (marker) {
      throw new Error(`V2 禁止连接旧系统：环境变量 ${key} 包含${marker.label}`);
    }
  }
}
