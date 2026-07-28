import 'reflect-metadata';
import process from 'node:process';
import { createCloudflareV2HttpServer } from '@v2-bootstrap';

declare const __V2_FUNCTION_NAME__: string;

const requiredSecrets = [
  'FIELD_ENCRYPTION_KEY',
  'HASH_SECRET',
  'ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET'
] as const;

function requireEnv(name: string) {
  const value = Deno.env.get(name)?.trim();
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

function firstEnv(...names: string[]) {
  for (const name of names) {
    const value = Deno.env.get(name)?.trim();
    if (value) return value;
  }
  throw new Error(`${names.join(' or ')} is required`);
}

function resolveEdgeDatabaseUrl() {
  const rawConnectionString = firstEnv('SUPABASE_DB_URL', 'DATABASE_URL');
  const connectionUrl = new URL(rawConnectionString);
  const projectUrl = new URL(requireEnv('SUPABASE_URL'));
  const projectRef = projectUrl.hostname.split('.', 1)[0];
  const directHost = `db.${projectRef}.supabase.co`;
  const isSupabaseDirect = connectionUrl.hostname === directHost;
  const isSupabasePooler = connectionUrl.hostname.endsWith('.pooler.supabase.com');

  if (!isSupabaseDirect && !isSupabasePooler) {
    return rawConnectionString;
  }

  connectionUrl.hostname = requireEnv('V2_DB_POOLER_HOST');
  connectionUrl.port = '6543';
  connectionUrl.username = `postgres.${projectRef}`;
  return connectionUrl.toString();
}

for (const name of requiredSecrets) {
  requireEnv(name);
}

Object.assign(process.env, {
  NODE_ENV: 'production',
  APP_PORT: '9999',
  APP_PUBLIC_URL: `${requireEnv('SUPABASE_URL').replace(/\/$/, '')}/functions/v1/v2-api`,
  CORS_ORIGIN: Deno.env.get('CORS_ORIGIN')?.trim() || 'https://daichongxitong-v2.pages.dev',
  DATABASE_URL: resolveEdgeDatabaseUrl(),
  JWT_SECRET: 'supabase-auth-provider-legacy-jwt-disabled',
  AUTH_PROVIDER: 'supabase',
  SUPABASE_EDGE_FUNCTION: 'true',
  SUPABASE_URL: requireEnv('SUPABASE_URL'),
  SUPABASE_ANON_KEY: firstEnv('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEY'),
  SUPABASE_SERVICE_ROLE_KEY: firstEnv('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'),
  FIRST_RELEASE_MODE: 'semi_auto',
  LEGACY_BUSINESS_READ_ONLY: 'true',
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
  ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET: requireEnv('ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET'),
  APPLE_BALANCE_WORKER_DISABLED: 'true',
  APPLE_GIFT_CARD_OCR_ENABLED: 'false'
});

const server = await createCloudflareV2HttpServer(`${__V2_FUNCTION_NAME__}/api`);
const port = Number(Deno.env.get('PORT') ?? 9999);

server.listen(port, '0.0.0.0');
