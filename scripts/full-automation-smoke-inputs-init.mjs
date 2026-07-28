#!/usr/bin/env node

import { constants, copyFileSync, chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const dryRun = args.includes('--dry-run');
const overwrite = args.includes('--overwrite');
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];

loadReleaseEnv();

const defaultTargetDir =
  getArgValue('--dir') ||
  getArgValue('--target-dir') ||
  normalizeString(process.env.FULL_AUTOMATION_SMOKE_INPUT_DIR) ||
  '/secure';

const inputSpecs = [
  {
    key: 'apple_status_real',
    label: 'Apple official status real smoke',
    fixture: 'scripts/fixtures/apple-status-smoke.example.json',
    pathArg: '--apple-status-real-input',
    envKey: 'APPLE_STATUS_REAL_SMOKE_INPUT',
    defaultName: 'apple-status-smoke.json'
  },
  {
    key: 'apple_status_task',
    label: 'Apple official status queued task smoke',
    fixture: 'scripts/fixtures/apple-status-task-smoke.example.json',
    pathArg: '--apple-status-task-input',
    envKey: 'APPLE_STATUS_TASK_SMOKE_INPUT',
    defaultName: 'apple-status-task-smoke.json'
  },
  {
    key: 'apple_balance_task',
    label: 'Apple balance queued task smoke',
    fixture: 'scripts/fixtures/apple-balance-task-smoke.example.json',
    pathArg: '--apple-balance-task-input',
    envKey: 'APPLE_BALANCE_TASK_SMOKE_INPUT',
    defaultName: 'apple-balance-task-smoke.json'
  },
  {
    key: 'apple_action_task',
    label: 'Apple action 5/5 queued task smoke',
    fixture: 'scripts/fixtures/apple-action-task-smoke.example.json',
    pathArg: '--apple-action-task-input',
    envKey: 'APPLE_ACTION_TASK_SMOKE_INPUT',
    defaultName: 'apple-action-task-smoke.json'
  },
  {
    key: 'apple_workers_real',
    label: 'Apple worker real page smoke',
    fixture: 'scripts/fixtures/apple-worker-smoke.example.json',
    pathArg: '--apple-workers-real-input',
    envKey: 'APPLE_WORKERS_REAL_SMOKE_INPUT',
    defaultName: 'apple-worker-smoke.json'
  },
  {
    key: 'platform_oauth_refresh',
    label: 'Platform OAuth refresh smoke',
    fixture: 'scripts/fixtures/platform-oauth-refresh-smoke.example.json',
    pathArg: '--platform-oauth-refresh-input',
    envKey: 'PLATFORM_OAUTH_REFRESH_SMOKE_INPUT',
    defaultName: 'platform-oauth-refresh-smoke.json'
  },
  {
    key: 'platform_business_api',
    label: 'Platform business API full coverage smoke',
    fixture: 'scripts/fixtures/platform-business-api-smoke.example.json',
    pathArg: '--platform-business-api-input',
    envKey: 'PLATFORM_BUSINESS_API_SMOKE_INPUT',
    defaultName: 'platform-business-api-smoke.json'
  }
];

const results = inputSpecs.map(initSmokeInput);
const ok = results.every((result) => result.status !== 'error');

if (jsonMode) {
  console.log(
    JSON.stringify(
      {
        ok,
        checkedAt: new Date().toISOString(),
        dryRun,
        overwrite,
        defaultTargetDir,
        envPrecedence: 'inherited process env > .env.production > .env',
        envFiles: envLoadReports,
        validForSmoke: false,
        results,
        nextActions: [
          'Edit every generated smoke input file with real disposable Apple accounts, admin tokens, platform credentials, idempotency keys, and safe test payloads.',
          'If /secure cannot be created on this host, rerun with --dir /path/to/secure-smoke-inputs or set FULL_AUTOMATION_SMOKE_INPUT_DIR to that secure directory before running plan/check/full-ready.',
          'Run npm run automation:smoke-inputs-check before running any real smoke command.',
          'Do not claim full_auto until the real smoke commands and production DB evidence gate pass.'
        ]
      },
      null,
      2
    )
  );
} else {
  printHumanReport(results);
}

if (!ok) process.exitCode = 1;

function getArgValue(name) {
  const index = args.indexOf(name);
  if (index >= 0) return args[index + 1] || null;
  const prefix = `${name}=`;
  const match = args.find((item) => item.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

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
  const values = parseEnvFile(path);
  let appliedCount = 0;
  let preservedInheritedCount = 0;
  for (const [key, value] of values.entries()) {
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
    keyCount: values.size,
    appliedCount,
    preservedInheritedCount
  });
}

function loadReleaseEnv() {
  loadEnvFile('.env');
  loadEnvFile('.env.production', { overrideLoaded: true });
}

function getTargetPath(spec) {
  return (
    getArgValue(spec.pathArg) ||
    normalizeString(process.env[spec.envKey]) ||
    join(defaultTargetDir, spec.defaultName)
  );
}

function bestEffortChmod(path, mode, warnings) {
  try {
    chmodSync(path, mode);
  } catch (error) {
    warnings.push(
      `could not chmod ${path} to ${mode.toString(8)}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

function initSmokeInput(spec) {
  const sourcePath = resolve(rootDir, spec.fixture);
  const targetPath = resolve(getTargetPath(spec));
  const warnings = [];

  if (!existsSync(sourcePath)) {
    return {
      key: spec.key,
      label: spec.label,
      pathArg: spec.pathArg,
      envKey: spec.envKey,
      sourcePath,
      targetPath,
      status: 'error',
      message: `fixture not found: ${sourcePath}`,
      warnings
    };
  }

  if (existsSync(targetPath) && !overwrite) {
    return {
      key: spec.key,
      label: spec.label,
      pathArg: spec.pathArg,
      envKey: spec.envKey,
      sourcePath,
      targetPath,
      status: 'skipped',
      message: 'skipped existing input; rerun with --overwrite only after backing up real secrets',
      warnings
    };
  }

  if (!dryRun) {
    try {
      mkdirSync(dirname(targetPath), { recursive: true, mode: 0o700 });
      bestEffortChmod(dirname(targetPath), 0o700, warnings);
      copyFileSync(sourcePath, targetPath, overwrite ? undefined : constants.COPYFILE_EXCL);
      bestEffortChmod(targetPath, 0o600, warnings);
    } catch (error) {
      return {
        key: spec.key,
        label: spec.label,
        pathArg: spec.pathArg,
        envKey: spec.envKey,
        sourcePath,
        targetPath,
        status: 'error',
        message: `could not initialize smoke input at ${targetPath}: ${
          error instanceof Error ? error.message : String(error)
        }. If this host cannot create /secure, rerun with --dir /path/to/secure-smoke-inputs or set FULL_AUTOMATION_SMOKE_INPUT_DIR to that secure directory before running plan/check/full-ready.`,
        warnings
      };
    }
  }

  return {
    key: spec.key,
    label: spec.label,
    pathArg: spec.pathArg,
    envKey: spec.envKey,
    sourcePath,
    targetPath,
    status: dryRun ? 'dry_run' : overwrite ? 'overwritten' : 'created',
    message:
      'created placeholder template only; replace every example value before running smoke input preflight',
    warnings
  };
}

function printHumanReport(results) {
  console.log('Full automation smoke input initializer');
  console.log('=======================================');
  console.log(
    'This creates placeholder template files only; it does not log in to Apple, call platform APIs, write DB records, or prove full_auto.'
  );
  console.log('Env precedence: inherited process env > .env.production > .env.');
  console.log('Existing files are not overwritten unless --overwrite is provided.');
  console.log();

  for (const result of results) {
    const marker =
      result.status === 'created' || result.status === 'overwritten'
        ? 'WRITE'
        : result.status === 'skipped'
          ? 'SKIP'
          : result.status === 'dry_run'
            ? 'DRY'
            : 'FIX';
    console.log(`[${marker}] ${result.label}`);
    console.log(`  from: ${result.sourcePath}`);
    console.log(`  to:   ${result.targetPath}`);
    console.log(`  arg:  ${result.pathArg}`);
    console.log(`  env:  ${result.envKey}`);
    console.log(`  - ${result.message}`);
    for (const warning of result.warnings) {
      console.log(`  - ${warning}`);
    }
  }

  console.log();
  console.log('Next: edit every generated file with real production-equivalent values.');
  console.log(
    'Then run: npm run automation:smoke-inputs-check with the same --dir, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to that secure directory.'
  );
}
