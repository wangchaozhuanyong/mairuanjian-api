#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const targetPath = '.env.production';
const examplePath = '.env.production.example';
const weakValuePattern =
  /(change_me|replace_with|placeholder|your[-_]?domain|example\.(com|net|org)|localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1|\.test(?::|\/|$)|\.invalid(?::|\/|$))/i;

function secret(bytes = 48) {
  return randomBytes(bytes).toString('base64url');
}

function parseArgs(argv) {
  const args = new Map();
  let force = false;

  for (const arg of argv) {
    if (arg === '--force') {
      force = true;
      continue;
    }

    const match = arg.match(/^--([a-z0-9-]+)=(.*)$/i);
    if (match) {
      args.set(match[1], match[2]);
    }
  }

  return { args, force };
}

function replaceLine(content, key, value) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return content.replace(new RegExp(`^${escapedKey}=.*$`, 'm'), `${key}=${value}`);
}

function assertExplicitProductionUrl(args, key, value) {
  if (!args.has(key)) return;

  const values = key === 'cors-origin' ? value.split(',') : [value];
  for (const rawValue of values) {
    const checkedValue = rawValue.trim();
    try {
      const url = new URL(checkedValue);
      if (url.protocol !== 'https:') {
        throw new Error(`${key} must use https://`);
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('must use https://')) {
        throw error;
      }
      throw new Error(`${key} must be a valid URL`, { cause: error });
    }

    if (weakValuePattern.test(checkedValue)) {
      throw new Error(
        `${key} must be a real production domain, not a placeholder or local-only value`
      );
    }
  }
}

function assertExplicitSupabaseDatabaseUrl(args, value) {
  if (!args.has('database-url')) return;

  let url;
  try {
    url = new URL(value);
  } catch (error) {
    throw new Error('database-url must be a valid PostgreSQL URL', { cause: error });
  }

  const hostname = url.hostname.toLowerCase();
  if (
    url.protocol !== 'postgresql:' ||
    (!hostname.endsWith('.supabase.co') && !hostname.endsWith('.supabase.com'))
  ) {
    throw new Error('database-url must point to Supabase PostgreSQL');
  }
  if (!url.password) {
    throw new Error('database-url must include the Supabase database password');
  }
  if (url.searchParams.get('sslmode') !== 'require') {
    throw new Error('database-url must include sslmode=require');
  }
  if (/uperydhdwgzvakyskask/i.test(value)) {
    throw new Error('database-url must not point to the retired Supabase project');
  }
}

function main() {
  const { args, force } = parseArgs(process.argv.slice(2));

  if (!existsSync(examplePath)) {
    console.error(`Missing ${examplePath}.`);
    process.exit(1);
  }

  if (existsSync(targetPath) && !force) {
    console.log(`Skipped ${targetPath} because it already exists.`);
    console.log('Use --force only after backing up the current production env file.');
    return;
  }

  const appPublicUrl = args.get('app-url') ?? 'https://example.com';
  const corsOrigin = args.get('cors-origin') ?? appPublicUrl;
  assertExplicitProductionUrl(args, 'app-url', appPublicUrl);
  assertExplicitProductionUrl(args, 'cors-origin', corsOrigin);
  const databaseUrl = args.get('database-url');
  if (databaseUrl) {
    assertExplicitSupabaseDatabaseUrl(args, databaseUrl);
  }
  const adminUsername = args.get('admin-username') ?? 'admin';
  const adminDisplayName = args.get('admin-display-name') ?? '管理员';
  const minioRootUser = args.get('minio-root-user') ?? `minio_${secret(9)}`;

  let content = readFileSync(examplePath, 'utf8');

  content = replaceLine(content, 'APP_PUBLIC_URL', appPublicUrl);
  content = replaceLine(content, 'CORS_ORIGIN', corsOrigin);
  if (databaseUrl) {
    content = replaceLine(content, 'DATABASE_URL', databaseUrl);
  }
  content = replaceLine(content, 'JWT_SECRET', secret(64));
  content = replaceLine(content, 'FIELD_ENCRYPTION_KEY', secret(48));
  content = replaceLine(content, 'HASH_SECRET', secret(64));
  content = replaceLine(content, 'SEED_ADMIN_USERNAME', adminUsername);
  content = replaceLine(content, 'SEED_ADMIN_PASSWORD', secret(30));
  content = replaceLine(content, 'SEED_ADMIN_DISPLAY_NAME', adminDisplayName);
  content = replaceLine(content, 'MINIO_ROOT_USER', minioRootUser);
  content = replaceLine(content, 'MINIO_ROOT_PASSWORD', secret(36));
  content = replaceLine(content, 'MINIO_ACCESS_KEY', minioRootUser);
  content = replaceLine(content, 'MINIO_SECRET_KEY', secret(36));

  writeFileSync(targetPath, content, { encoding: 'utf8', mode: 0o600 });

  console.log(`Created ${targetPath} with generated production secret values.`);
  console.log('Secrets were written to the env file only and were not printed.');
  if (weakValuePattern.test(appPublicUrl) || weakValuePattern.test(corsOrigin)) {
    console.log('Replace APP_PUBLIC_URL and CORS_ORIGIN with the real production domain.');
  }
  console.log('Run npm run prod:env:check after filling real production values.');
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Failed to initialize production env');
  process.exit(1);
}
