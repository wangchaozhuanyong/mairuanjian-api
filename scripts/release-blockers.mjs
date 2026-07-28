#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const checklistIds = ['telegram_test', 'prod_env', 'git_baseline'];
const passedStatuses = new Set(['passed']);
const jsonMode = process.argv.includes('--json');
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];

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
  const env = parseEnvFile(path);
  let appliedCount = 0;
  let preservedInheritedCount = 0;
  for (const [key, value] of env.entries()) {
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
    keyCount: env.size,
    appliedCount,
    preservedInheritedCount
  });
}

function loadReleaseEnv() {
  loadEnvFile('.env');
  loadEnvFile('.env.production', { overrideLoaded: true });
}

function printEnvLoadSummary() {
  console.log('Env precedence: inherited process env > .env.production > .env.');
  for (const report of envLoadReports) {
    console.log(
      `Loaded ${report.path}: ${report.exists ? `${report.appliedCount}/${report.keyCount} keys applied` : 'missing'}${
        report.preservedInheritedCount
          ? `, ${report.preservedInheritedCount} inherited keys preserved`
          : ''
      }`
    );
  }
}

function getReleaseMode() {
  const productionEnv = parseEnvFile('.env.production');
  return (process.env.FIRST_RELEASE_MODE || productionEnv.get('FIRST_RELEASE_MODE') || '').trim();
}

function canDeferTelegramGate() {
  return getReleaseMode() === 'semi_auto';
}

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options
  });
}

function firstLines(value, count = 5) {
  return value
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.replace(/^- /, ''))
    .slice(0, count);
}

function formatDatabaseUnavailable(error) {
  const message = error instanceof Error ? error.message : String(error || 'Database check failed');
  const databaseHost = message.match(/Can't reach database server at `([^`]+)`/);
  if (databaseHost) {
    return `Database unavailable at ${databaseHost[1]}; production checklist and automation evidence were not read.`;
  }
  return (
    message
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ||
    'Database unavailable; production checklist and automation evidence were not read.'
  );
}

function productionEnvStatus() {
  if (!existsSync('.env.production')) {
    return {
      ok: false,
      summary: 'Missing .env.production',
      details: ['Run npm run prod:env:init, then set real production values.']
    };
  }

  const result = run(process.execPath, ['scripts/validate-production-env.mjs']);
  if (result.status === 0) {
    return {
      ok: true,
      summary: 'Production env check passed',
      details: []
    };
  }

  return {
    ok: false,
    summary: 'Production env check failed',
    details: firstLines(result.stderr || result.stdout)
  };
}

async function loadPrismaClient() {
  try {
    const module = await import('@prisma/client');
    return module.PrismaClient;
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Cannot load @prisma/client'
    };
  }
}

function normalizeChecklistItems(value) {
  const items = value && typeof value === 'object' && !Array.isArray(value) ? value.items : value;
  return Array.isArray(items) ? items : [];
}

async function databaseStatus() {
  const PrismaClient = await loadPrismaClient();
  if (PrismaClient.error) {
    return {
      ok: false,
      telegramOk: false,
      checklist: new Map(),
      details: [PrismaClient.error]
    };
  }

  const prisma = new PrismaClient();
  try {
    const [telegramConfigs, checklistParameter] = await Promise.all([
      prisma.telegramConfig.findMany({
        where: { deletedAt: null },
        orderBy: [{ lastTestAt: 'desc' }, { updatedAt: 'desc' }],
        take: 20
      }),
      prisma.systemParameter.findUnique({
        where: { key: 'maintenance_launch_checklist' }
      })
    ]);
    const successfulTelegram = telegramConfigs.find(
      (config) =>
        config.enabled &&
        config.botTokenEncrypted &&
        config.chatId &&
        config.lastTestStatus === 'success'
    );
    const checklist = new Map(
      normalizeChecklistItems(checklistParameter?.value)
        .filter((item) => checklistIds.includes(item?.id))
        .map((item) => [item.id, item])
    );

    return {
      ok: true,
      telegramOk: Boolean(successfulTelegram),
      telegramSummary: successfulTelegram
        ? `Passed via ${successfulTelegram.notificationName}`
        : 'No enabled Telegram config has a successful real test.',
      checklist,
      details: []
    };
  } catch (error) {
    return {
      ok: false,
      telegramOk: false,
      checklist: new Map(),
      details: [formatDatabaseUnavailable(error)]
    };
  } finally {
    await prisma.$disconnect();
  }
}

function gitReadinessStatus() {
  const result = run(process.execPath, ['scripts/git-readiness.mjs']);
  const status = run('git', ['status', '--short', '--untracked-files=all']);
  const scanOk = result.status === 0;
  const statusOk = status.status === 0;
  const hasChanges = statusOk && Boolean(status.stdout.trim());
  return {
    ok: scanOk && statusOk && !hasChanges,
    scanOk,
    hasChanges,
    details: !scanOk
      ? firstLines(result.stderr || result.stdout)
      : !statusOk
        ? firstLines(status.stderr || status.stdout)
        : hasChanges
          ? [
              'Git readiness scan passed, but working tree has uncommitted or untracked files pending review.'
            ]
          : firstLines(result.stderr || result.stdout)
  };
}

function automationEvidenceStatus() {
  const result = run(process.execPath, ['scripts/automation-evidence-status.mjs', '--strict'], {
    env: { ...process.env, AUTOMATION_EVIDENCE_REQUIRE: 'true' }
  });
  return {
    ok: result.status === 0,
    details: firstLines(result.stdout || result.stderr, 80)
  };
}

function checklistPassed(database, id) {
  const item = database.checklist.get(id);
  return Boolean(item && passedStatuses.has(item.status));
}

function printBlocker({ title, owner, status, action, verify, evidence }) {
  console.log(`- ${title}`);
  console.log(`  owner: ${owner}`);
  console.log(`  status: ${status}`);
  console.log(`  action: ${action}`);
  console.log(`  verify: ${verify}`);
  console.log(`  evidence: ${evidence}`);
}

function printEvidenceWarning({ title, status, action, verify }) {
  console.log(`- ${title}`);
  console.log(`  status: ${status}`);
  console.log(`  action: ${action}`);
  console.log(`  verify: ${verify}`);
}

function dedupeStrings(values) {
  return [...new Set(values.filter((item) => typeof item === 'string' && item.trim()))];
}

function buildNextActions({ blockers, deferredItems, evidenceWarnings }) {
  const actions = [
    ...blockers.map((item) => item.action),
    ...evidenceWarnings.map((item) => item.action),
    ...deferredItems.map((item) => item.action)
  ];
  if (blockers.length) {
    actions.push(
      'After every blocking item is resolved, rerun npm run release:blockers and npm run release:ready.'
    );
  } else {
    actions.push('Run npm run release:ready as the final strict gate before release.');
  }
  return dedupeStrings(actions);
}

function buildRepairSteps({
  blockers,
  deferredItems,
  evidenceWarnings,
  productionEnv,
  database,
  git,
  automationEvidence
}) {
  const steps = [
    {
      status: productionEnv.ok ? 'OK' : 'FIX',
      title: 'production env',
      action: productionEnv.ok
        ? 'production env check passed for this report; keep it as evidence but still run the final release gate.'
        : 'fix .env.production and rerun npm run prod:env:review && npm run prod:env:check.'
    },
    {
      status: database.ok ? 'OK' : 'FIX',
      title: 'production database evidence',
      action: database.ok
        ? 'production database was readable for this report.'
        : 'run npm run prod:db:diagnose from a server or CI network that can resolve and reach the production database, then rerun release blockers.'
    },
    {
      status: git.ok ? 'OK' : 'FIX',
      title: 'git baseline',
      action: git.ok
        ? 'git working tree passed the readiness scan for this report; still record git_baseline evidence before release.'
        : 'review the working tree and docs/INITIAL_COMMIT_PLAN.md, then commit/push only after owner approval and record git_baseline evidence.'
    },
    {
      status: automationEvidence.ok ? 'OK' : 'FIX',
      title: 'automation evidence',
      action: automationEvidence.ok
        ? 'automation evidence gate passed for this report.'
        : 'complete Apple status/action/balance evidence, platform OAuth/business API evidence, and historical normal Apple ID evidence, then rerun npm run automation:evidence-status:strict.'
    }
  ];
  if (deferredItems.length) {
    steps.push({
      status: 'DEFER',
      title: 'semi-auto deferred items',
      action:
        'semi-auto release may defer Telegram and full automation evidence, but the UI and docs must keep them labeled as deferred, not ready.'
    });
  }
  if (evidenceWarnings.length) {
    steps.push({
      status: 'WARN',
      title: 'evidence warnings',
      action: 'review every warning before treating the report as launch evidence.'
    });
  }
  if (blockers.length === 0) {
    steps.push({
      status: 'RUN',
      title: 'final release gate',
      action: 'run npm run release:ready as the final strict gate.'
    });
  }
  return steps;
}

function redactReportText(value) {
  return String(value)
    .replace(/((?:[?&]|\b)(?:token|secret|password|key)=)[^&\s'"]+/gi, '$1***')
    .replace(/((?:postgres|postgresql|mysql|redis):\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@')
    .replace(/((?:https?|socks5?):\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@');
}

function redactReportValue(value) {
  if (typeof value === 'string') return redactReportText(value);
  if (Array.isArray(value)) return value.map((item) => redactReportValue(item));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redactReportValue(item)])
    );
  }
  return value;
}

function printJsonReport({
  generatedAt,
  blockers,
  deferredItems,
  evidenceWarnings,
  productionEnv,
  database,
  automationEvidence,
  git,
  telegramDeferred,
  nextActions,
  repairSteps
}) {
  const report = {
    ok: blockers.length === 0,
    status: blockers.length ? 'blocked' : 'ready',
    generatedAt,
    command: 'npm run release:blockers',
    mode: 'read_only',
    releaseMode: getReleaseMode() === 'full_auto' ? 'full_auto' : 'semi_auto',
    telegramDeferred,
    envPrecedence: 'inherited process env > .env.production > .env',
    envFiles: envLoadReports,
    counts: {
      blockers: blockers.length,
      deferred: deferredItems.length,
      evidenceWarnings: evidenceWarnings.length
    },
    blockers,
    deferredItems,
    evidenceWarnings,
    nextActions,
    repairSteps,
    checks: {
      productionEnv: {
        ok: productionEnv.ok,
        summary: productionEnv.summary,
        details: productionEnv.details
      },
      database: {
        ok: database.ok,
        telegramOk: database.telegramOk,
        telegramSummary: database.telegramSummary ?? null,
        details: database.details
      },
      git: {
        ok: git.ok,
        scanOk: git.scanOk,
        hasChanges: git.hasChanges,
        details: git.details
      },
      automationEvidence: {
        ok: automationEvidence.ok,
        details: automationEvidence.details
      }
    },
    finalGate: 'npm run release:ready',
    message: blockers.length
      ? 'Release blockers reported; do not treat release as ready.'
      : 'No blocking item detected by this report; run npm run release:ready as the final strict gate.'
  };

  console.log(JSON.stringify(redactReportValue(report), null, 2));
}

async function main() {
  loadReleaseEnv();
  const telegramDeferred = canDeferTelegramGate();

  const [database, productionEnv, git] = await Promise.all([
    databaseStatus(),
    Promise.resolve(productionEnvStatus()),
    Promise.resolve(gitReadinessStatus())
  ]);
  const automationEvidence = automationEvidenceStatus();

  const blockers = [];
  const deferredItems = [];
  const evidenceWarnings = [];

  if (!database.ok) {
    blockers.push({
      title: 'Production database evidence',
      owner: '技术',
      status:
        'Production database was not reachable; launch checklist, Telegram evidence, and live automation evidence were not verified from production data.',
      action:
        'Run npm run prod:db:diagnose from a server or CI environment that can reach the production database, then rerun release blockers and strict automation evidence gates.',
      verify:
        'npm run prod:db:diagnose && npm run release:blockers && npm run launch:gates:strict && npm run automation:evidence-status:strict',
      evidence:
        'release:blockers can read maintenance_launch_checklist, telegram_configs, automation_tasks, system_parameters, and platform_sync_logs from the production database'
    });
    evidenceWarnings.push({
      title: 'Production database evidence unavailable',
      status:
        'Database was not reachable, so Telegram checklist state and live automation evidence were not verified from production data.',
      action:
        'Run npm run prod:db:diagnose and this report again from a server or CI environment that can reach the production database before treating live evidence as confirmed.',
      verify:
        'npm run prod:db:diagnose && npm run release:blockers && npm run automation:evidence-status:strict'
    });
  }

  if (!database.telegramOk || !checklistPassed(database, 'telegram_test')) {
    if (telegramDeferred) {
      deferredItems.push({
        title: 'Telegram real test',
        owner: '运营 / 管理员',
        status:
          'Deferred for semi-auto release. Bot Token and Chat ID can be filled later in /system/notifications.',
        action:
          'After deployment, configure a real Telegram Bot Token and Chat ID, enable it, and send a real test message.',
        verify: 'npm run launch:gates',
        evidence:
          'npm run launch:checklist -- --id=telegram_test --status=passed --evidence="Telegram test send passed in notification center; npm run launch:gates shows Telegram passed"'
      });
    } else {
      blockers.push({
        title: 'Telegram real test',
        owner: '运营 / 管理员',
        status: database.telegramSummary ?? 'unknown',
        action:
          'Configure a real Telegram Bot Token and Chat ID in /system/notifications, enable it, and send a real test message.',
        verify: 'npm run launch:gates',
        evidence:
          'npm run launch:checklist -- --id=telegram_test --status=passed --evidence="Telegram test send passed in notification center; npm run launch:gates shows Telegram passed"'
      });
    }
  }

  if (!productionEnv.ok) {
    const prodEnvAction = productionEnv.ok
      ? 'Production env check already passed. Review the public values, then record prod_env evidence in the launch checklist.'
      : 'Set FIRST_RELEASE_MODE with npm run prod:env:set-mode -- --mode=semi_auto, set real HTTPS APP_PUBLIC_URL and CORS_ORIGIN, then run production env checks.';

    blockers.push({
      title: 'Production env',
      owner: '技术',
      status: productionEnv.summary,
      action: prodEnvAction,
      verify: 'npm run prod:env:review && npm run prod:env:check',
      evidence:
        'npm run launch:checklist -- --id=prod_env --status=passed --evidence="npm run prod:env:check passed; APP_PUBLIC_URL=https://admin.company.com"'
    });
  }

  if (!git.ok) {
    blockers.push({
      title: 'Git baseline',
      owner: '负责人',
      status:
        git.scanOk && git.hasChanges
          ? 'Git readiness scan passed, but working tree still has uncommitted or untracked files and git_baseline is not passed.'
          : 'Git readiness failed; fix the safety scan before recording git_baseline.',
      action:
        'Review docs/INITIAL_COMMIT_PLAN.md, approve the initial commit/push strategy, then commit/push only after explicit authorization.',
      verify: 'npm run git:readiness:verbose',
      evidence:
        'npm run launch:checklist -- --id=git_baseline --status=passed --evidence="initial commit pushed to origin/main after npm run release:review and npm run git:readiness:verbose passed"'
    });
  } else if (database.ok && !checklistPassed(database, 'git_baseline')) {
    blockers.push({
      title: 'Git baseline checklist evidence',
      owner: '负责人',
      status:
        'Git readiness passed, but git_baseline is not passed in the production launch checklist.',
      action:
        'Confirm the Git baseline, commit/push strategy, and reviewed clean working tree, then record git_baseline with the launch checklist CLI.',
      verify: 'npm run launch:gates:strict && npm run git:readiness:verbose',
      evidence:
        'npm run launch:checklist -- --id=git_baseline --status=passed --evidence="initial commit pushed to origin/main after npm run release:review and npm run git:readiness:verbose passed"'
    });
  }

  if (!automationEvidence.ok) {
    if (telegramDeferred) {
      deferredItems.push({
        title: 'Full automation evidence',
        owner: '技术 / 运营',
        status:
          'Deferred for semi-auto release. Apple status/action/balance evidence, historical normal Apple ID evidence, and platform automation evidence remain post-launch roadmap items.',
        action:
          'Finish Apple status/action/balance workers, historical normal Apple ID official evidence audit, and platform business API online validation, then run the evidence gate.',
        verify: 'npm run automation:evidence-status:strict',
        evidence:
          'Current Apple/page/platform success evidence and historical normal Apple ID audit status are shown by npm run automation:evidence-status'
      });
      evidenceWarnings.push({
        title: 'Full automation evidence not verified',
        status:
          'Semi-auto mode defers Apple status/action/balance Worker, historical normal Apple ID evidence, and platform business API evidence; this is not proof that full automation is production-ready.',
        action:
          'Complete Apple Worker, historical normal Apple ID evidence audit, and platform business API online validation, then require npm run automation:evidence-status:strict to pass.',
        verify: 'npm run automation:evidence-status:strict'
      });
    } else {
      blockers.push({
        title: 'Full automation evidence',
        owner: '技术 / 运营',
        status: 'Automation evidence gate did not pass.',
        action:
          'Complete current-config Apple status/action/balance worker evidence, historical normal Apple ID official evidence, and platform business API operation evidence.',
        verify: 'npm run automation:evidence-status:strict',
        evidence:
          'npm run automation:evidence-status:strict shows all Apple, historical normal Apple ID, and platform automation evidence checks passed'
      });
    }
  }

  const generatedAt = new Date().toISOString();
  const nextActions = buildNextActions({ blockers, deferredItems, evidenceWarnings });
  const repairSteps = buildRepairSteps({
    blockers,
    deferredItems,
    evidenceWarnings,
    productionEnv,
    database,
    git,
    automationEvidence
  });

  if (jsonMode) {
    printJsonReport({
      generatedAt,
      blockers,
      deferredItems,
      evidenceWarnings,
      productionEnv,
      database,
      automationEvidence,
      git,
      telegramDeferred,
      nextActions,
      repairSteps
    });
    return;
  }

  console.log('Release blockers');
  console.log('================');
  console.log(`Generated at: ${generatedAt}`);
  console.log(
    'Mode: read-only; no files, database rows, notifications, commits, or pushes are changed.'
  );
  printEnvLoadSummary();
  console.log();

  if (blockers.length) {
    console.log(`Blocking items: ${blockers.length}`);
    for (const blocker of blockers) {
      printBlocker(blocker);
    }
  } else {
    console.log('No blocking item detected by this report.');
    console.log('Run npm run release:ready as the final strict gate.');
  }

  if (deferredItems.length) {
    console.log();
    console.log(`Deferred items: ${deferredItems.length}`);
    for (const item of deferredItems) {
      printBlocker(item);
    }
  }

  if (evidenceWarnings.length) {
    console.log();
    console.log(`Evidence warnings: ${evidenceWarnings.length}`);
    for (const warning of evidenceWarnings) {
      printEvidenceWarning(warning);
    }
  }

  if (nextActions.length) {
    console.log();
    console.log('Next actions');
    console.log('------------');
    for (const action of nextActions) console.log(`- ${action}`);
  }

  if (repairSteps.length) {
    console.log();
    console.log('Repair order');
    console.log('------------');
    for (const step of repairSteps) {
      console.log(`- ${step.status} ${step.title}: ${step.action}`);
    }
  }

  if (!productionEnv.ok && productionEnv.details.length) {
    console.log();
    console.log('Production env details:');
    for (const detail of productionEnv.details) console.log(`- ${detail}`);
  }

  if (!database.ok && database.details.length) {
    console.log();
    console.log('Database details:');
    for (const detail of database.details) console.log(`- ${detail}`);
  }

  if (!automationEvidence.ok && automationEvidence.details.length) {
    console.log();
    console.log('Automation evidence details:');
    for (const detail of automationEvidence.details) console.log(`- ${detail}`);
  }

  console.log();
  console.log('Final gate: npm run release:ready');
}

await main();
