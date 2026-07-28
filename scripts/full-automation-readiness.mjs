#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const jsonMode = process.argv.includes('--json');
const productionEnvFile = process.env.PROD_ENV_FILE || '.env.production';
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];
const transcriptLines = [];
const originalConsoleLog = console.log.bind(console);

function stringifyLogArg(value) {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

console.log = (...args) => {
  transcriptLines.push(args.map((arg) => stringifyLogArg(arg)).join(' '));
  if (!jsonMode) originalConsoleLog(...args);
};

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

function getReleaseMode() {
  const productionEnv = parseEnvFile(productionEnvFile);
  return (
    process.env.FIRST_RELEASE_MODE ||
    productionEnv.get('FIRST_RELEASE_MODE') ||
    'semi_auto'
  ).trim();
}

function isEnabled(key) {
  return process.env[key] === 'true';
}

function getAppleWebProcessRole() {
  return process.env.APPLE_WEB_CHECK_PROCESS_ROLE || 'api';
}

function appleWebCurrentProcessConsumesTasks() {
  return process.env.APPLE_WEB_CHECK_WORKER_ENABLED !== 'false';
}

function getAppleWebRuntimePreflightCheck() {
  if (
    isEnabled('APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED') &&
    getAppleWebProcessRole() !== 'dedicated_worker'
  ) {
    return {
      title: 'Apple Web Runtime Preflight',
      command: 'docker',
      args: [
        'compose',
        '--env-file',
        productionEnvFile,
        '-f',
        'docker-compose.prod.yml',
        '-f',
        'docker-compose.apple-worker.yml',
        'exec',
        '-T',
        'apple-web-worker',
        'npm',
        'run',
        'apple-web:runtime-check',
        '--',
        '--strict',
        '--apple-login-page'
      ],
      note: 'Dedicated Apple web worker mode is selected; running runtime preflight inside the apple-web-worker container.'
    };
  }

  return {
    title: 'Apple Web Runtime Preflight',
    command: process.execPath,
    args: ['scripts/apple-web-worker-runtime-check.mjs', '--strict', '--apple-login-page']
  };
}

function runCheck(check) {
  console.log();
  console.log(`== ${check.title} ==`);
  if (check.note) {
    console.log(check.note);
  }
  if (check.type === 'release-mode') {
    const releaseMode = getReleaseMode();
    const ok = releaseMode === 'full_auto';
    console.log(`FIRST_RELEASE_MODE=${releaseMode}`);
    console.log(
      ok
        ? 'Full-auto release mode is selected.'
        : 'Full automation readiness requires FIRST_RELEASE_MODE=full_auto. Semi-auto mode can run the business, but it cannot be used to claim unattended full automation.'
    );
    if (!ok) {
      console.log('Next action: npm run prod:env:set-mode -- --mode=full_auto');
    }
    return {
      title: check.title,
      ok,
      nextAction: ok
        ? null
        : 'Set FIRST_RELEASE_MODE=full_auto only after production Apple Worker, action/balance workers, platform API templates, and evidence gates are ready.'
    };
  }

  const checkArgs = getCheckArgs(check);
  const result = spawnSync(check.command, checkArgs, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...check.env }
  });

  const stdoutText = result.stdout.trimEnd();
  const stderrText = result.stderr.trimEnd();
  const extraDetails = getCheckExtraDetails(check, stdoutText, stderrText);

  if (stdoutText.trim()) {
    console.log(stdoutText);
  }
  if (stderrText.trim()) {
    console.log(stderrText);
  }
  if (result.error) {
    console.log(result.error.message);
    if (check.advisory) {
      console.log(
        `${check.title} could not run; this advisory check does not change the hard gate.`
      );
      return {
        title: check.title,
        ok: true,
        advisory: true,
        advisoryOk: false,
        nextAction: getFailedCheckNextAction(check),
        exitCode: null,
        ...extraDetails
      };
    }
    return {
      title: check.title,
      ok: false,
      nextAction: getFailedCheckNextAction(check),
      exitCode: null,
      ...extraDetails
    };
  }
  if (result.status !== 0) {
    if (check.advisory) {
      console.log(
        `${check.title} reported pending inputs; this advisory check does not change the hard gate.`
      );
      return {
        title: check.title,
        ok: true,
        advisory: true,
        advisoryOk: false,
        nextAction: getFailedCheckNextAction(check),
        exitCode: result.status,
        ...extraDetails
      };
    }
    console.log(`${check.title} exited with code ${result.status}.`);
    return {
      title: check.title,
      ok: false,
      nextAction: getFailedCheckNextAction(check),
      exitCode: result.status,
      ...extraDetails
    };
  }
  return {
    title: check.title,
    ok: true,
    ...(check.advisory ? { advisory: true, advisoryOk: true } : {}),
    nextAction: null,
    exitCode: result.status,
    ...extraDetails
  };
}

function getCheckArgs(check) {
  if (jsonMode && check.title === 'Production Smoke Input Fill Plan') {
    return [...check.args, '--json'];
  }
  if (jsonMode && check.title === 'Production Smoke Input Preflight') {
    return [...check.args, '--json'];
  }
  if (jsonMode && check.title === 'Automation Evidence Gate') {
    return [...check.args, '--json'];
  }
  if (jsonMode && check.title === 'Production Database Diagnostics') {
    return [...check.args, '--json'];
  }
  return check.args;
}

function getCheckExtraDetails(check, stdoutText, stderrText) {
  if (check.title === 'Production Database Diagnostics') {
    return {
      productionDatabaseChecks: parseProductionDatabaseJsonChecks(stdoutText)
    };
  }
  if (check.title === 'Apple Web Runtime Preflight') {
    return {
      appleWebRuntimeChecks: parseAppleWebRuntimeJsonChecks(stdoutText)
    };
  }
  if (check.title === 'Production Smoke Input Fill Plan') {
    return {
      smokeInputDefaultTargetDir: parseSmokeInputDefaultTargetDirJson(stdoutText),
      smokeInputFillPlan: parseSmokeInputFillPlanJson(stdoutText)
    };
  }
  if (check.title === 'Production Smoke Input Preflight') {
    return {
      smokeInputChecks: parseSmokeInputJsonChecks(stdoutText)
    };
  }
  if (check.title !== 'Automation Evidence Gate') return {};
  return {
    automationEvidenceChecks:
      parseAutomationEvidenceJsonChecks(stdoutText) ??
      parseAutomationEvidenceChecks(`${stdoutText}\n${stderrText}`)
  };
}

function getFailedCheckNextAction(check) {
  if (check.title === 'Production Env Check') {
    return 'Fix the production env errors above, then rerun npm run prod:env:check before rerunning automation:full-ready.';
  }
  if (check.title === 'Production Database Diagnostics') {
    return 'Run npm run prod:db:diagnose from the production server or CI network, fix DNS/TCP/Prisma connectivity, then rerun automation:full-ready.';
  }
  if (check.title === 'Apple Web Runtime Preflight') {
    if (getAppleWebProcessRole() === 'dedicated_worker' && !appleWebCurrentProcessConsumesTasks()) {
      return 'Set APPLE_WEB_CHECK_WORKER_ENABLED=true for the dedicated apple-web-worker process, then rerun npm run apple-web:runtime-check -- --strict --apple-login-page.';
    }
    if (
      isEnabled('APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED') &&
      getAppleWebProcessRole() !== 'dedicated_worker'
    ) {
      return 'Start the dedicated apple-web-worker stack, then rerun this gate so the preflight executes inside the worker container.';
    }
    return 'Configure Apple exit proxy or sing-box, APPLE_WEB_CHECK_GATEWAY_REGIONS, Playwright runtime, and rerun npm run apple-web:runtime-check -- --strict --apple-login-page.';
  }
  if (check.title === 'Apple Action Worker Contract') {
    return 'Ensure APPLE_ACTION_WORKER_DISABLED is not true, keep or replace the built-in action worker, then rerun npm run apple-action:contract-check -- --strict.';
  }
  if (check.title === 'Apple Balance Worker Contract') {
    return 'Ensure APPLE_BALANCE_WORKER_DISABLED is not true, keep or replace the built-in balance worker, then rerun npm run apple-balance:contract-check -- --strict.';
  }
  if (check.title === 'Automation Evidence Gate') {
    return 'Run npm run automation:evidence-status:strict from a network that can read production DB, then complete the listed Apple/page/platform evidence actions until every check passes.';
  }
  if (check.title === 'Apple Normal Status Evidence Audit') {
    return `Run npm run apple:normal-evidence-audit -- --env-file=${productionEnvFile} --strict from a network that can read production DB, then recheck or downgrade any normal Apple IDs that lack Apple official page evidence.`;
  }
  if (check.title === 'Production Smoke Input Fill Plan') {
    return 'Run npm run automation:smoke-inputs:plan, fill every listed placeholder/missing/full_auto field with real production-equivalent values, then rerun automation:smoke-inputs-check.';
  }
  if (check.title === 'Production Smoke Input Preflight') {
    return 'Run npm run automation:smoke-inputs:init (scripts/full-automation-smoke-inputs-init.mjs), use npm run automation:smoke-inputs:plan (scripts/full-automation-smoke-inputs-plan.mjs) to fill every listed field with real production-equivalent inputs, then run npm run automation:smoke-inputs-check.';
  }
  return 'Review the failed section above and rerun automation:full-ready after fixing it.';
}

function tailText(value, maxLength = 12_000) {
  if (value.length <= maxLength) return value;
  return value.slice(value.length - maxLength);
}

function parseAutomationEvidenceChecks(output) {
  const checks = [];
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^- ([a-z0-9_:-]+): ([a-z_]+) \| (.*)$/);
    if (!match) continue;
    checks.push({
      key: match[1],
      status: match[2],
      message: match[3]
    });
  }
  return checks;
}

function parseAutomationEvidenceJsonChecks(output) {
  const text = output.trim();
  if (!text.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed?.checks)) return null;
    return parsed.checks
      .filter(
        (check) =>
          check &&
          typeof check === 'object' &&
          typeof check.key === 'string' &&
          typeof check.status === 'string' &&
          typeof check.message === 'string'
      )
      .map((check) => ({
        key: check.key,
        status: check.status,
        message: check.message,
        nextActions: Array.isArray(check.nextActions)
          ? check.nextActions.filter((item) => typeof item === 'string' && item.trim())
          : []
      }));
  } catch {
    return null;
  }
}

function parseAppleWebRuntimeJsonChecks(output) {
  const text = output.trim();
  if (!text.startsWith('{')) return [];
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed?.checks)) return [];
    return parsed.checks
      .filter(
        (check) =>
          check &&
          typeof check === 'object' &&
          typeof check.key === 'string' &&
          typeof check.label === 'string' &&
          typeof check.status === 'string' &&
          typeof check.message === 'string'
      )
      .map((check) => ({
        key: check.key,
        label: check.label,
        status: check.status,
        message: check.message,
        nextActions: Array.isArray(check.nextActions)
          ? check.nextActions.filter((item) => typeof item === 'string' && item.trim())
          : []
      }));
  } catch {
    return [];
  }
}

function parseProductionDatabaseJsonChecks(output) {
  const text = output.trim();
  if (!text.startsWith('{')) return [];
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed?.checks)) return [];
    return parsed.checks
      .filter(
        (check) =>
          check &&
          typeof check === 'object' &&
          typeof check.key === 'string' &&
          typeof check.label === 'string' &&
          typeof check.status === 'string' &&
          typeof check.message === 'string'
      )
      .map((check) => ({
        key: check.key,
        label: check.label,
        status: check.status,
        message: check.message,
        nextActions: Array.isArray(check.nextActions)
          ? check.nextActions.filter((item) => typeof item === 'string' && item.trim())
          : []
      }));
  } catch {
    return [];
  }
}

function parseSmokeInputJsonChecks(output) {
  const text = output.trim();
  if (!text.startsWith('{')) return [];
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed?.results)) return [];
    return parsed.results
      .filter(
        (check) =>
          check &&
          typeof check === 'object' &&
          typeof check.key === 'string' &&
          typeof check.label === 'string' &&
          typeof check.status === 'string'
      )
      .map((check) => {
        const nextActions = [
          ...(Array.isArray(check.issues) ? check.issues : []),
          ...(Array.isArray(check.warnings) ? check.warnings : [])
        ].filter((item) => typeof item === 'string' && item.trim());
        return {
          key: check.key,
          label: check.label,
          status: check.status,
          path: typeof check.path === 'string' ? check.path : null,
          message:
            nextActions[0] ??
            (check.status === 'normal'
              ? 'Smoke input is present and passes local preflight checks.'
              : 'Smoke input needs attention before real smoke execution.'),
          nextActions
        };
      });
  } catch {
    return [];
  }
}

function parseSmokeInputFillPlanJson(output) {
  const text = output.trim();
  if (!text.startsWith('{')) return [];
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed?.results)) return [];
    return parsed.results
      .filter(
        (item) =>
          item &&
          typeof item === 'object' &&
          typeof item.key === 'string' &&
          typeof item.label === 'string' &&
          typeof item.status === 'string'
      )
      .map((item) => ({
        key: item.key,
        label: item.label,
        status: item.status,
        path: typeof item.path === 'string' ? item.path : null,
        pathArg: typeof item.pathArg === 'string' ? item.pathArg : null,
        envKey: typeof item.envKey === 'string' ? item.envKey : null,
        smokeCommand: typeof item.smokeCommand === 'string' ? item.smokeCommand : null,
        placeholderPaths: normalizeStringArray(item.placeholderPaths),
        missingRequiredPaths: normalizeStringArray(item.missingRequiredPaths),
        fullAutoWarnings: normalizeStringArray(item.fullAutoWarnings),
        guidance: typeof item.guidance === 'string' ? item.guidance : ''
      }));
  } catch {
    return [];
  }
}

function parseSmokeInputDefaultTargetDirJson(output) {
  const text = output.trim();
  if (!text.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(text);
    return typeof parsed?.defaultTargetDir === 'string' && parsed.defaultTargetDir.trim()
      ? parsed.defaultTargetDir.trim()
      : null;
  } catch {
    return null;
  }
}

function normalizeStringArray(value) {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === 'string' && item.trim())
    : [];
}

function getAutomationEvidenceChecks(results) {
  return results.flatMap((result) =>
    Array.isArray(result.automationEvidenceChecks) ? result.automationEvidenceChecks : []
  );
}

function getProductionDatabaseChecks(results) {
  return results.flatMap((result) =>
    Array.isArray(result.productionDatabaseChecks) ? result.productionDatabaseChecks : []
  );
}

function getAppleWebRuntimeChecks(results) {
  return results.flatMap((result) =>
    Array.isArray(result.appleWebRuntimeChecks) ? result.appleWebRuntimeChecks : []
  );
}

function getSmokeInputChecks(results) {
  return results.flatMap((result) =>
    Array.isArray(result.smokeInputChecks) ? result.smokeInputChecks : []
  );
}

function getSmokeInputFillPlan(results) {
  return results.flatMap((result) =>
    Array.isArray(result.smokeInputFillPlan) ? result.smokeInputFillPlan : []
  );
}

function getSmokeInputDefaultTargetDir(results) {
  return (
    results
      .map((result) =>
        typeof result.smokeInputDefaultTargetDir === 'string'
          ? result.smokeInputDefaultTargetDir.trim()
          : ''
      )
      .find(Boolean) ?? null
  );
}

function redactReadinessOutput(value) {
  return value
    .replace(/((?:[?&]|\b)(?:token|secret|password|key)=)[^&\s'"]+/gi, '$1***')
    .replace(/((?:postgres|postgresql|mysql|redis):\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@')
    .replace(/((?:https?|socks5?):\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@');
}

function printHeader() {
  console.log('Full automation readiness');
  console.log('=========================');
  console.log(`Generated at: ${new Date().toISOString()}`);
  console.log(
    'Mode: hard gate for full automation. No files, database rows, Apple accounts, platform orders, notifications, commits, or pushes are changed.'
  );
  console.log();
  console.log(
    'This command is stricter than semi-auto release checks: every section must pass before claiming Apple/platform full automation is production-ready.'
  );
  console.log(
    'Env precedence: inherited process env > PROD_ENV_FILE or .env.production > .env. Secret values are never printed.'
  );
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

function printFooter(results) {
  const ok = results.every((item) => item.ok);
  console.log();
  console.log('Readiness summary');
  console.log('-----------------');
  if (ok) {
    console.log('Full automation readiness gate passed.');
    console.log(
      'You still need normal release gates, deployment, and production smoke tests before opening production traffic.'
    );
    return;
  }
  console.log('Full automation readiness gate failed.');
  console.log(
    'Do not claim unattended Apple/platform automation until every failed section above passes in the production or production-equivalent environment.'
  );
  console.log();
  console.log('Failed sections and next actions');
  console.log('--------------------------------');
  for (const result of getFailedSections(results)) {
    console.log(`- ${result.title}: ${result.nextAction}`);
  }
  printOperationalRepairOrder(results);
}

function hasFailed(results, title) {
  return results.some((item) => item.title === title && !item.ok);
}

function printRepairStep(status, title, action) {
  console.log(`- ${status} ${title}: ${action}`);
}

function getFailedSections(results) {
  return results
    .filter((item) => !item.ok)
    .map((item) => ({
      title: item.title,
      nextAction: item.nextAction
    }));
}

function getNextActions(results) {
  const actions = [];
  for (const result of results) {
    if ((result.ok && result.advisoryOk !== false) || typeof result.nextAction !== 'string') {
      continue;
    }
    const action = result.nextAction.trim();
    if (action && !actions.includes(action)) {
      actions.push(action);
    }
  }
  return actions;
}

function getOperationalRepairSteps(results) {
  return [
    {
      status: hasFailed(results, 'Production Env Check') ? 'FIX' : 'OK',
      title: 'production env',
      action: hasFailed(results, 'Production Env Check')
        ? 'fix prod:env:check errors first; full automation evidence is meaningless if production env is invalid.'
        : 'production env check passed for the effective environment.'
    },
    {
      status: hasFailed(results, 'Production Database Diagnostics') ? 'FIX' : 'OK',
      title: 'production database connectivity',
      action: hasFailed(results, 'Production Database Diagnostics')
        ? 'run prod:db:diagnose from the production server or CI network, then fix DNS, TCP, SSL, DATABASE_URL, or Prisma connectivity before checking automation evidence.'
        : 'production database diagnostics passed; live evidence can be read from the effective database.'
    },
    {
      status: hasFailed(results, 'Apple Web Runtime Preflight') ? 'FIX' : 'OK',
      title: 'Apple web worker and exit nodes',
      action: hasFailed(results, 'Apple Web Runtime Preflight')
        ? 'configure Playwright runtime, one real task consumer, Apple exit proxy or sing-box, and APPLE_WEB_CHECK_GATEWAY_REGIONS, then rerun apple-web:runtime-check -- --strict --apple-login-page.'
        : 'Apple web runtime preflight passed.'
    },
    {
      status: hasFailed(results, 'Automation Evidence Gate') ? 'RUN' : 'OK',
      title: 'production smoke input preflight',
      action: hasFailed(results, 'Automation Evidence Gate')
        ? 'run npm run automation:smoke-inputs:init (scripts/full-automation-smoke-inputs-init.mjs) to create secure untracked /secure/*.json placeholder templates, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to a secure directory and use the same directory for init/plan/check/full-ready. Use npm run automation:smoke-inputs:plan (scripts/full-automation-smoke-inputs-plan.mjs) to fill real disposable Apple accounts, admin tokens, platform credentials and safe test payloads, then run npm run automation:smoke-inputs-check before any real smoke command. This catches missing files, placeholder values, partial Apple action coverage, and missing platform order/delivery/refund coverage before writing production evidence.'
        : 'current production evidence gate passed; rerun automation:smoke-inputs-check before the next production-equivalent smoke batch or after changing smoke input files.'
    },
    {
      status:
        hasFailed(results, 'Automation Evidence Gate') ||
        hasFailed(results, 'Apple Web Runtime Preflight')
          ? 'RUN'
          : 'OK',
      title: 'Apple status real smoke rehearsal',
      action:
        hasFailed(results, 'Automation Evidence Gate') ||
        hasFailed(results, 'Apple Web Runtime Preflight')
          ? 'copy scripts/fixtures/apple-status-smoke.example.json to a secure untracked path such as /secure/apple-status-smoke.json, fill a real disposable Apple test account and expectedResultStatus, then run npm run apple-status:real-smoke -- --input /secure/apple-status-smoke.json to prove Apple official sign-in classification before creating queued check_status tasks.'
          : 'current Apple web runtime and production evidence passed; rerun apple-status:real-smoke after changing Apple worker, proxy, session, selector, or status classification rules.'
    },
    {
      status: hasFailed(results, 'Automation Evidence Gate') ? 'RUN' : 'OK',
      title: 'Apple status queued task smoke',
      action: hasFailed(results, 'Automation Evidence Gate')
        ? 'copy scripts/fixtures/apple-status-task-smoke.example.json to a secure untracked path such as /secure/apple-status-task-smoke.json, fill the admin API base URL, admin bearer token, existing disposable Apple account record id, expectedResultStatus, and gatewayRegion, then run npm run apple-status:task-smoke -- --input /secure/apple-status-task-smoke.json to prove the backend queue, Apple Web Worker, and database resultPayload applePageEvidence path.'
        : 'current production DB evidence passed; rerun apple-status:task-smoke after changing Apple worker queue consumption, gateway selection, result writeback, or test account configuration.'
    },
    {
      status: hasFailed(results, 'Apple Action Worker Contract') ? 'FIX' : 'OK',
      title: 'Apple action executor',
      action: hasFailed(results, 'Apple Action Worker Contract')
        ? 'ensure APPLE_ACTION_WORKER_DISABLED is not true, keep the built-in worker or replace it with the real topup/cancel/change/check executor, then rerun apple-action:contract-check -- --strict.'
        : 'Apple action executor protocol contract passed; this only proves the command can start and returns valid JSON. It does not prove Apple topup, cancel_subscription, change_phone, change_security, or check_renewal actions are production-ready. Queued task smoke and production DB evidence are still required.'
    },
    {
      status: hasFailed(results, 'Automation Evidence Gate') ? 'RUN' : 'OK',
      title: 'Apple action queued task smoke',
      action: hasFailed(results, 'Automation Evidence Gate')
        ? 'copy scripts/fixtures/apple-action-task-smoke.example.json to a secure untracked path such as /secure/apple-action-task-smoke.json, fill the admin API base URL, admin bearer token, existing disposable Apple account record id, taskTypes, and safe inputPayloads, then run npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json to prove the backend queue, Apple Action Worker, and database resultPayload applePageEvidence path. For topup/cancel_subscription/change_phone/change_security, first configure the matching APPLE_ACTION_WORKER_*_RECIPE_JSON, set APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true, and include the task confirmation field such as confirmTopupAutomation=true. For T1702/full_auto closure, taskTypes must cover all five actions and requireFullCoverage=true; set allowDestructiveActions=true only for disposable accounts when testing topup/cancel/change actions.'
        : 'current production DB evidence passed; rerun apple-action:task-smoke after changing Apple action worker queue consumption, action result writeback, high-risk task input payloads, or test account configuration.'
    },
    {
      status: hasFailed(results, 'Apple Balance Worker Contract') ? 'FIX' : 'OK',
      title: 'Apple balance executor',
      action: hasFailed(results, 'Apple Balance Worker Contract')
        ? 'ensure APPLE_BALANCE_WORKER_DISABLED is not true, keep the built-in worker or replace it with the real Apple balance executor, then rerun apple-balance:contract-check -- --strict.'
        : 'Apple balance executor protocol contract passed; this only proves the command can start and returns valid JSON. It does not prove real Apple balance page read is production-ready. Queued task smoke and production DB evidence are still required.'
    },
    {
      status: hasFailed(results, 'Automation Evidence Gate') ? 'RUN' : 'OK',
      title: 'Apple balance queued task smoke',
      action: hasFailed(results, 'Automation Evidence Gate')
        ? 'copy scripts/fixtures/apple-balance-task-smoke.example.json to a secure untracked path such as /secure/apple-balance-task-smoke.json, fill the admin API base URL, admin bearer token, existing disposable Apple account record id, and optional expectedBalance/expectedCurrency, then run npm run apple-balance:task-smoke -- --input /secure/apple-balance-task-smoke.json to prove the backend queue, Apple Balance Worker, and database resultPayload applePageEvidence path.'
        : 'current production DB evidence passed; rerun apple-balance:task-smoke after changing Apple balance worker queue consumption, balance result writeback, expected currency, or test account configuration.'
    },
    {
      status: hasFailed(results, 'Automation Evidence Gate') ? 'RUN' : 'OK',
      title: 'Apple real smoke rehearsal',
      action: hasFailed(results, 'Automation Evidence Gate')
        ? 'copy scripts/fixtures/apple-worker-smoke.example.json to a secure untracked path such as /secure/apple-worker-smoke.json, fill a real disposable Apple test account, then run npm run apple-workers:real-smoke -- --input /secure/apple-worker-smoke.json before creating normal tasks that write production DB evidence.'
        : 'current production DB evidence passed; rerun apple-workers:real-smoke after changing Apple worker, proxy, session, selector, or test account configuration.'
    },
    {
      status: hasFailed(results, 'Automation Evidence Gate') ? 'RUN' : 'OK',
      title: 'Platform OAuth refresh smoke rehearsal',
      action: hasFailed(results, 'Automation Evidence Gate')
        ? 'copy scripts/fixtures/platform-oauth-refresh-smoke.example.json to a secure untracked path such as /secure/platform-oauth-refresh-smoke.json, fill the admin API base URL, admin bearer token, platform, and refresh-token expectations, then run npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json to prove the backend refresh route, external OAuth token endpoint, encrypted token save, and oauth_token_refresh log path.'
        : 'current production DB evidence passed; rerun platform-oauth-refresh:smoke after changing platform token URL, app credentials, refresh token storage, OAuth refresh mapping, or network egress.'
    },
    {
      status: hasFailed(results, 'Automation Evidence Gate') ? 'RUN' : 'OK',
      title: 'Platform business API real smoke rehearsal',
      action: hasFailed(results, 'Automation Evidence Gate')
        ? 'copy scripts/fixtures/platform-business-api-smoke.example.json to a secure untracked path such as /secure/platform-business-api-smoke.json, fill the admin API base URL, admin bearer token, platform, operations array or discoverOperations=true, requiredOperations, idempotency keys, and safe test order payloads, then run npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json for every required platform operation. For T1706/full_auto closure, requireFullCoverage=true must cover order_sync, delivery_push, and refund_query unless production has an explicit required-operation override; narrowed overrides must also set allowRequiredOperationOverride=true and match automation:evidence-status:strict.'
        : 'current production DB evidence passed; rerun platform-business-api:smoke for every affected operation after changing platform URL, token, signature, payload template, idempotency key, or success response mapping.'
    },
    {
      status: hasFailed(results, 'Automation Evidence Gate') ? 'FIX' : 'OK',
      title: 'current production evidence',
      action: hasFailed(results, 'Automation Evidence Gate')
        ? 'run automation:evidence-status:strict from a network that can read production DB, then complete Apple status/action/balance, platform OAuth refresh, and platform business API evidence until it passes.'
        : 'current production evidence gate passed.'
    },
    {
      status: hasFailed(results, 'Apple Normal Status Evidence Audit') ? 'FIX' : 'OK',
      title: 'historical normal Apple IDs',
      action: hasFailed(results, 'Apple Normal Status Evidence Audit')
        ? `run apple:normal-evidence-audit -- --env-file=${productionEnvFile} --strict and recheck or downgrade normal accounts without Apple official page evidence.`
        : 'historical normal Apple ID evidence audit passed.'
    },
    {
      status: hasFailed(results, 'Release Mode') ? 'WAIT' : 'OK',
      title: 'full_auto switch',
      action: hasFailed(results, 'Release Mode')
        ? 'switch to FIRST_RELEASE_MODE=full_auto only after the items above pass, then rerun automation:full-ready.'
        : 'FIRST_RELEASE_MODE=full_auto is selected; keep rerunning this gate after any config or worker change.'
    }
  ];
}

function printOperationalRepairOrder(results) {
  console.log();
  console.log('Operational repair order');
  console.log('------------------------');
  console.log(
    'Follow this order on production or a production-equivalent host. Do not skip ahead or mark full_auto ready from local-only output.'
  );
  for (const step of getOperationalRepairSteps(results)) {
    printRepairStep(step.status, step.title, step.action);
  }
}

function printJsonSummary(results, ok, checkedAt) {
  const output = transcriptLines.join('\n');
  originalConsoleLog(
    JSON.stringify(
      {
        ok,
        status: ok ? 'normal' : 'error',
        checkedAt,
        releaseMode: getReleaseMode() === 'full_auto' ? 'full_auto' : 'semi_auto',
        mode: 'hard_gate',
        command: 'npm run automation:full-ready',
        envPrecedence: 'inherited process env > PROD_ENV_FILE or .env.production > .env',
        envFiles: envLoadReports,
        results,
        automationEvidenceChecks: getAutomationEvidenceChecks(results),
        productionDatabaseChecks: getProductionDatabaseChecks(results),
        appleWebRuntimeChecks: getAppleWebRuntimeChecks(results),
        smokeInputDefaultTargetDir: getSmokeInputDefaultTargetDir(results),
        smokeInputFillPlan: getSmokeInputFillPlan(results),
        smokeInputChecks: getSmokeInputChecks(results),
        failedSections: getFailedSections(results),
        nextActions: getNextActions(results),
        repairSteps: getOperationalRepairSteps(results),
        outputTail: tailText(redactReadinessOutput(output)),
        message: ok
          ? 'Full automation readiness gate passed.'
          : 'Full automation readiness gate failed; do not claim unattended full automation.'
      },
      null,
      2
    )
  );
}

function main() {
  loadEnvFile('.env');
  loadEnvFile(productionEnvFile, { overrideLoaded: true });
  const checkedAt = new Date().toISOString();
  printHeader();

  const checks = [
    { title: 'Release Mode', type: 'release-mode' },
    {
      title: 'Production Env Check',
      command: process.execPath,
      args: ['scripts/validate-production-env.mjs'],
      env: { VALIDATE_PRODUCTION_ENV_EFFECTIVE: 'true' }
    },
    {
      title: 'Production Database Diagnostics',
      command: process.execPath,
      args: ['scripts/production-database-diagnostics.mjs']
    },
    getAppleWebRuntimePreflightCheck(),
    {
      title: 'Production Smoke Input Fill Plan',
      command: process.execPath,
      args: ['scripts/full-automation-smoke-inputs-plan.mjs'],
      advisory: true
    },
    {
      title: 'Production Smoke Input Preflight',
      command: process.execPath,
      args: ['scripts/full-automation-smoke-inputs-check.mjs'],
      advisory: true
    },
    {
      title: 'Apple Action Worker Contract',
      command: process.execPath,
      args: ['scripts/apple-action-worker-contract-check.mjs', '--strict'],
      env: { APPLE_ACTION_WORKER_STRICT: 'true' }
    },
    {
      title: 'Apple Balance Worker Contract',
      command: process.execPath,
      args: ['scripts/apple-balance-worker-contract-check.mjs', '--strict'],
      env: { APPLE_BALANCE_WORKER_STRICT: 'true' }
    },
    {
      title: 'Automation Evidence Gate',
      command: process.execPath,
      args: ['scripts/automation-evidence-status.mjs', '--strict'],
      env: { AUTOMATION_EVIDENCE_REQUIRE: 'true' }
    },
    {
      title: 'Apple Normal Status Evidence Audit',
      command: process.execPath,
      args: [
        'scripts/apple-normal-status-evidence-audit.mjs',
        `--env-file=${productionEnvFile}`,
        '--strict',
        '--sample-size=20'
      ],
      env: { APPLE_NORMAL_EVIDENCE_AUDIT_STRICT: 'true' }
    }
  ];

  const results = checks.map(runCheck);
  const ok = results.every((result) => result.ok);
  printFooter(results);
  if (jsonMode) printJsonSummary(results, ok, checkedAt);
  if (!ok) process.exitCode = 1;
}

main();
