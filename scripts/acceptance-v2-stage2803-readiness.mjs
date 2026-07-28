#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const require = createRequire(import.meta.url);
const {
  IdBusinessV2AppleActionWorkerClient
} = require('../apps/api/dist/id-business-v2/renewals/id-business-v2-apple-action-worker.client.js');

const strict = process.argv.includes('--strict');
const jsonMode = process.argv.includes('--json');
const inheritedEnvKeys = new Set(Object.keys(process.env));
const requiredActions = [
  { taskType: 'topup', operationType: 'topup', label: '充值' },
  { taskType: 'open_subscription', operationType: 'open', label: '开通' },
  { taskType: 'cancel_subscription', operationType: 'cancel', label: '取消' }
];

function parseEnvFile(pathname) {
  if (!existsSync(pathname)) return new Map();
  const values = new Map();
  for (const rawLine of readFileSync(pathname, 'utf8').split(/\r?\n/)) {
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

function loadEnvFile(pathname, { overrideLoaded = false } = {}) {
  const values = parseEnvFile(pathname);
  for (const [key, value] of values.entries()) {
    if (process.env[key] === undefined || (overrideLoaded && !inheritedEnvKeys.has(key))) {
      process.env[key] = value;
    }
  }
  return {
    path: pathname,
    exists: existsSync(pathname),
    keyCount: values.size
  };
}

function isAppleOfficialHttpsPage(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' && (hostname === 'apple.com' || hostname.endsWith('.apple.com'))
    );
  } catch {
    return false;
  }
}

function safeIso(value) {
  return value instanceof Date ? value.toISOString() : null;
}

function safeDatabaseErrorCode(error) {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof error.code === 'string' &&
    /^[A-Z][0-9]{4}$/.test(error.code)
  ) {
    return `database_query_${error.code}`;
  }
  return error instanceof Error && error.name
    ? `database_query_${error.name}`
    : 'database_query_failed';
}

const envFiles = [
  loadEnvFile('.env'),
  loadEnvFile('apps/api/.env'),
  loadEnvFile('.env.production', { overrideLoaded: true })
];
const workerClient = new IdBusinessV2AppleActionWorkerClient();
const runtime = workerClient.getRuntimeStatus();
const evidenceActions = requiredActions.map(({ taskType, label }) => ({
  taskType,
  label,
  verified: false,
  operationId: null,
  evidenceId: null,
  completedAt: null
}));
let databaseQuery = {
  attempted: false,
  ok: false,
  errorCode: null
};
let prisma = null;

try {
  if (!process.env.DATABASE_URL) {
    databaseQuery = {
      attempted: false,
      ok: false,
      errorCode: 'database_url_missing'
    };
  } else if (!runtime.workerConfigFingerprint) {
    databaseQuery = {
      attempted: false,
      ok: false,
      errorCode: 'worker_fingerprint_missing'
    };
  } else {
    databaseQuery.attempted = true;
    prisma = new PrismaClient();
    const rows = await Promise.all(
      requiredActions.map(({ taskType, operationType }) =>
        prisma.idBusinessV2RenewalEvidence.findFirst({
          where: {
            actionType: taskType,
            workerConfigFingerprint: runtime.workerConfigFingerprint,
            operation: {
              is: {
                operationType,
                status: 'completed',
                appleOfficialExecuted: true,
                workerConfigFingerprint: runtime.workerConfigFingerprint,
                settledAt: {
                  not: null
                }
              }
            }
          },
          select: {
            id: true,
            operationId: true,
            actionType: true,
            pageUrl: true,
            completedAt: true,
            workerConfigFingerprint: true
          },
          orderBy: [{ completedAt: 'desc' }, { id: 'desc' }]
        })
      )
    );
    rows.forEach((row, index) => {
      const expected = requiredActions[index];
      const verified = Boolean(
        row &&
        row.actionType === expected.taskType &&
        row.workerConfigFingerprint === runtime.workerConfigFingerprint &&
        isAppleOfficialHttpsPage(row.pageUrl)
      );
      if (!verified) return;
      evidenceActions[index] = {
        taskType: expected.taskType,
        label: expected.label,
        verified: true,
        operationId: row.operationId,
        evidenceId: row.id,
        completedAt: safeIso(row.completedAt)
      };
    });
    databaseQuery.ok = true;
  }
} catch (error) {
  databaseQuery = {
    attempted: true,
    ok: false,
    errorCode: safeDatabaseErrorCode(error)
  };
} finally {
  if (prisma) await prisma.$disconnect().catch(() => undefined);
}

const verifiedCount = evidenceActions.filter((action) => action.verified).length;
const automaticReadyCount = runtime.actions.filter((action) => action.automaticReady).length;
const failures = [];
if (!runtime.workerLoopEnabled) failures.push('V2 Apple Worker 任务循环未开启');
if (!runtime.commandConfigured) failures.push('Apple 动作 Worker 命令未配置或已停用');
if (runtime.configurationError) failures.push('Apple 动作 Worker 配置无效');
if (!runtime.allowDestructiveRecipes) failures.push('破坏性动作配方未获明确启用');
for (const action of runtime.actions) {
  if (!action.recipeConfigured) {
    failures.push(
      `${requiredActions.find((item) => item.taskType === action.taskType)?.label}配方未配置`
    );
  } else if (!action.recipeValid) {
    failures.push(
      `${requiredActions.find((item) => item.taskType === action.taskType)?.label}配方安全校验未通过`
    );
  }
  if (action.safetyLimitRequired && !action.safetyLimitConfigured) {
    failures.push(
      `${requiredActions.find((item) => item.taskType === action.taskType)?.label}自动执行金额上限未配置或无效`
    );
  }
}
if (databaseQuery.errorCode === 'database_query_P2021') {
  failures.push('生产数据库缺少 V2 续费官网证据表，相关 Prisma migration 尚未部署');
} else if (!databaseQuery.ok) {
  failures.push('V2 官网证据数据库查询未通过');
}
for (const action of evidenceActions) {
  if (!action.verified) failures.push(`${action.label}缺少当前 Worker 指纹下的已结算官网证据`);
}

const result = {
  ok: failures.length === 0,
  strict,
  checkedAt: new Date().toISOString(),
  envFiles,
  runtime: {
    workerLoopEnabled: runtime.workerLoopEnabled,
    commandConfigured: runtime.commandConfigured,
    actionWorkerDisabled: runtime.actionWorkerDisabled,
    configurationError: runtime.configurationError,
    allowDestructiveRecipes: runtime.allowDestructiveRecipes,
    workerConfigFingerprint: runtime.workerConfigFingerprint,
    automaticReadyCount,
    requiredCount: requiredActions.length,
    actions: runtime.actions
  },
  evidence: {
    verifiedCount,
    requiredCount: requiredActions.length,
    allVerified: verifiedCount === requiredActions.length,
    actions: evidenceActions
  },
  databaseQuery,
  failures,
  nextActions: [
    ...(databaseQuery.errorCode === 'database_query_P2021'
      ? ['经生产变更确认后先部署尚未应用的 V2 Prisma migrations，再重新运行只读门禁']
      : []),
    '运行 npm run apple-web:runtime-check -- --strict --apple-login-page --json，确认 Apple 登录页和授权出口地区',
    '配置并通过安全校验的充值、开通、取消三类生产动作配方，以及充值/开通明确金额上限',
    '配置 V2 验证码一次性接管流程；验证码不得写入日志、证据或长期业务字段',
    '使用获准的一次性 Apple 测试账号分别完成三类真实官网动作并完成本地结算',
    '三类证据必须使用当前 workerConfigFingerprint；更改 Worker 配置后需要重新验收'
  ],
  successBoundary:
    '只有三类动作均自动就绪，并存在当前 Worker 配置指纹下的 Apple 官方 HTTPS 已结算证据，V2803 才可通过'
};

if (jsonMode) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`V2803 自动化就绪门禁：${result.ok ? '通过' : '未通过'}`);
  console.log(`动作配置：${automaticReadyCount}/${requiredActions.length}`);
  console.log(`官网证据：${verifiedCount}/${requiredActions.length}`);
  for (const failure of failures) console.log(`- ${failure}`);
}

if (strict && !result.ok) process.exitCode = 1;
