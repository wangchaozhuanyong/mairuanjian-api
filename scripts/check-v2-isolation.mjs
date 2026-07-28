#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const failures = [];

const sourceChecks = [
  {
    name: 'v2-api-loads-only-v2-business-runtime',
    file: 'apps/api/src/v2-app.module.ts',
    includes: ['V2AuthModule', 'IdBusinessV2Module', 'validateV2Env'],
    excludes: [
      "from './app.module'",
      'AppleAccountsModule',
      'AppleOrdersModule',
      'CodeOrdersModule',
      'RedeemCodesModule'
    ]
  },
  {
    name: 'v2-auth-exposes-a-dedicated-controller',
    file: 'apps/api/src/v2-auth/v2-auth.module.ts',
    includes: ['V2AuthController'],
    excludes: ["import { AuthController } from '../auth/auth.controller'"]
  },
  {
    name: 'v2-auth-has-no-registration-endpoint',
    file: 'apps/api/src/v2-auth/v2-auth.controller.ts',
    includes: ["@Post('login')", "@Post('logout')", "@Get('me')", "@Post('refresh')"],
    excludes: ["@Post('register')", "@Post('signup')", 'createUser']
  },
  {
    name: 'v2-frontend-uses-its-own-login-page',
    file: 'apps/admin/src/v2-router.ts',
    includes: ["import('@/v2/views/V2LoginView.vue')"],
    excludes: ["import('@/views/auth/LoginView.vue')", "path: '/register'"]
  },
  {
    name: 'v2-login-explicitly-has-no-registration',
    file: 'apps/admin/src/v2/views/V2LoginView.vue',
    includes: ['本系统不提供用户注册', '登录新版后台'],
    excludes: ['注册账号', '立即注册', '创建账号']
  },
  {
    name: 'v2-environment-blocks-legacy-connections',
    file: 'apps/api/src/config/v2-env.validation.ts',
    includes: ['LEGACY_RUNTIME_MARKERS', 'V2 禁止连接旧系统'],
    excludes: []
  }
];

for (const check of sourceChecks) {
  const source = readProjectFile(check.file);
  if (source === null) continue;

  const missing = check.includes.filter((text) => !source.includes(text));
  const forbidden = check.excludes.filter((text) => source.includes(text));
  if (missing.length || forbidden.length) {
    failures.push(
      `${check.name}: missing=${JSON.stringify(missing)} forbidden=${JSON.stringify(forbidden)}`
    );
    continue;
  }

  console.log(`[PASS] ${check.name}`);
}

checkLocalEnvironment();

if (failures.length) {
  console.error(`V2 isolation check failed (${failures.length}):`);
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log(`[V2 isolation] PASSED: ${sourceChecks.length} source checks`);

function readProjectFile(file) {
  const absolutePath = path.join(rootDir, file);
  if (!existsSync(absolutePath)) {
    failures.push(`${file}: missing file`);
    return null;
  }
  return readFileSync(absolutePath, 'utf8');
}

function checkLocalEnvironment() {
  const envPath = path.join(rootDir, '.env');
  if (!existsSync(envPath)) {
    console.log('[SKIP] local-env-has-no-legacy-runtime-target: .env is absent');
    return;
  }

  const legacyPatterns = [/uperydhdwgzvakyskask/i, /damatong\.net/i, /13\.214\.152\.29/];
  const legacyKeys = readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .filter((line) =>
      legacyPatterns.some((pattern) => pattern.test(line.slice(line.indexOf('=') + 1)))
    )
    .map((line) => line.slice(0, line.indexOf('=')));

  if (legacyKeys.length) {
    failures.push(`local .env contains blocked legacy targets in: ${legacyKeys.join(', ')}`);
    return;
  }

  console.log('[PASS] local-env-has-no-legacy-runtime-target');
}
