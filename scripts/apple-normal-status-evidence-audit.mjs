#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];
const validAppleStatuses = new Set([
  'normal',
  'need_verify',
  'locked',
  'password_error',
  'risk',
  'unknown'
]);

function parseArgs(argv) {
  const args = new Map();
  const flags = new Set();
  for (const arg of argv) {
    if (arg.startsWith('--') && arg.includes('=')) {
      const index = arg.indexOf('=');
      args.set(arg.slice(2, index), arg.slice(index + 1));
      continue;
    }
    if (arg.startsWith('--')) {
      flags.add(arg.slice(2));
    }
  }
  return { args, flags };
}

function usage() {
  console.log(`Usage:
  npm run apple:normal-evidence-audit
  npm run apple:normal-evidence-audit -- --strict
  npm run apple:normal-evidence-audit -- --env-file=.env.production --strict
  npm run apple:normal-evidence-audit -- --json --sample-size=50

Options:
  --env-file=PATH       Load this env file after .env. Defaults to APPLE_NORMAL_EVIDENCE_AUDIT_ENV_FILE or .env
  --strict              Exit with code 1 when any normal Apple ID lacks official evidence
  --json                Print machine-readable JSON
  --sample-size=N       Number of unverified examples to print. Defaults to 20
  --page-size=N         Prisma page size for read-only scan. Defaults to 200

This script is read-only. It does not change Apple IDs, tasks, status checks, logs, or env files.
`);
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

function getPositiveInteger(value, fallback, minimum = 1) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= minimum ? Math.floor(parsed) : fallback;
}

function toRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value;
}

function getString(record, ...keys) {
  const data = toRecord(record);
  if (!data) return null;
  for (const key of keys) {
    const value = data[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function normalizeAppleOfficialEvidenceUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || (hostname !== 'apple.com' && !hostname.endsWith('.apple.com')))
      return null;
    if (isAppleCredentialPageUrl(url)) return null;
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

function isAppleCredentialPageUrl(url) {
  return /\/(sign-?in|auth|authorize)\b/i.test(url.pathname);
}

function normalizeEvidenceTimestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function maskAppleId(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const [localPart, domainPart] = text.split('@');
  if (!domainPart) {
    const tail = text.slice(-4);
    return `${'*'.repeat(Math.max(3, text.length - tail.length))}${tail}`;
  }
  const localHead = localPart.slice(0, 2);
  const domainParts = domainPart.split('.');
  const domainHead = domainParts[0]?.slice(0, 1) ?? '';
  const suffix = domainParts.length > 1 ? domainParts.at(-1) : '';
  return `${localHead || '*'}***@${domainHead || '*'}***${suffix ? `.${suffix}` : ''}`;
}

function getDatabaseTarget(databaseUrl) {
  try {
    const url = new URL(databaseUrl);
    return `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ''}/${url.pathname.replace(/^\//, '')}`;
  } catch {
    return 'unparseable DATABASE_URL';
  }
}

function hasStructuredApplePageEvidence(payload) {
  const data = toRecord(payload);
  if (!data) return null;
  const evidence = toRecord(data.applePageEvidence) ?? data;
  const pageUrl = normalizeAppleOfficialEvidenceUrl(getString(evidence, 'pageUrl', 'url'));
  const checkedAt = normalizeEvidenceTimestamp(
    getString(evidence, 'checkedAt', 'completedAt', 'finishedAt')
  );
  const pageSummary =
    getString(evidence, 'pageSummary', 'evidenceSummary', 'summary') ??
    getString(evidence, 'pageTitle');

  if (!pageUrl || !checkedAt || !pageSummary) return null;

  return {
    pageUrl,
    checkedAt,
    pageSummary: pageSummary.slice(0, 120)
  };
}

function getAutomationResultStatus(task) {
  const payload = toRecord(task.resultPayload);
  const resultStatus = getString(payload, 'resultStatus', 'accountStatus');
  if (resultStatus && validAppleStatuses.has(resultStatus)) return resultStatus;
  return null;
}

function getAutomationEvidence(task) {
  const resultStatus = getAutomationResultStatus(task);
  if (resultStatus !== 'normal') return null;
  const payload = toRecord(task.resultPayload);
  const evidence = hasStructuredApplePageEvidence(payload);
  if (!evidence) return null;
  return {
    source: 'automation_task',
    id: task.id,
    createdAt: task.createdAt,
    finishedAt: task.finishedAt ?? task.updatedAt,
    ...evidence
  };
}

function getStatusCheckEvidence(statusCheck) {
  if (statusCheck.resultStatus !== 'normal') return null;
  const remark = typeof statusCheck.remark === 'string' ? statusCheck.remark : '';
  if (!remark.includes('Apple官网证据')) return null;

  const pageUrl = normalizeAppleOfficialEvidenceUrl(remark.match(/url=([^；\n]+)/)?.[1]?.trim());
  const checkedAt = normalizeEvidenceTimestamp(remark.match(/checkedAt=([^；\n]+)/)?.[1]?.trim());
  const pageSummary = remark.match(/summary=([^\n]+)/)?.[1]?.trim();

  if (!pageUrl || !checkedAt || !pageSummary) return null;

  return {
    source: 'status_check',
    id: statusCheck.id,
    createdAt: statusCheck.createdAt,
    pageUrl,
    checkedAt,
    pageSummary: pageSummary.slice(0, 120)
  };
}

function findAccountEvidence(account) {
  for (const statusCheck of account.statusChecks) {
    const evidence = getStatusCheckEvidence(statusCheck);
    if (evidence) return evidence;
  }

  for (const task of account.automationTasks) {
    const evidence = getAutomationEvidence(task);
    if (evidence) return evidence;
  }

  return null;
}

async function scanNormalAccounts(prisma, { pageSize, sampleSize }) {
  const total = await prisma.appleAccount.count({
    where: { status: 'normal', deletedAt: null }
  });
  const evidenceCounts = {
    status_check: 0,
    automation_task: 0
  };
  const needsReviewSamples = [];
  let verifiedCount = 0;
  let needsReviewCount = 0;

  for (let skip = 0; skip < total; skip += pageSize) {
    const accounts = await prisma.appleAccount.findMany({
      where: { status: 'normal', deletedAt: null },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      skip,
      take: pageSize,
      select: {
        id: true,
        appleId: true,
        appleIdNormalized: true,
        region: true,
        currency: true,
        createdAt: true,
        updatedAt: true,
        statusChecks: {
          where: { resultStatus: 'normal' },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            resultStatus: true,
            checkType: true,
            remark: true,
            createdAt: true
          }
        },
        automationTasks: {
          where: {
            taskType: 'check_status',
            status: { in: ['success', 'need_review'] }
          },
          orderBy: [{ finishedAt: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }],
          take: 5,
          select: {
            id: true,
            status: true,
            resultPayload: true,
            createdAt: true,
            updatedAt: true,
            finishedAt: true
          }
        }
      }
    });

    for (const account of accounts) {
      const evidence = findAccountEvidence(account);
      if (evidence) {
        verifiedCount += 1;
        evidenceCounts[evidence.source] += 1;
        continue;
      }

      needsReviewCount += 1;
      if (needsReviewSamples.length < sampleSize) {
        needsReviewSamples.push({
          id: account.id,
          appleIdMasked: maskAppleId(account.appleIdNormalized || account.appleId),
          region: account.region,
          currency: account.currency,
          createdAt: account.createdAt,
          updatedAt: account.updatedAt,
          latestStatusCheckId: account.statusChecks[0]?.id ?? null,
          latestAutomationTaskId: account.automationTasks[0]?.id ?? null
        });
      }
    }
  }

  return {
    normalAccountCount: total,
    verifiedCount,
    needsReviewCount,
    evidenceCounts,
    needsReviewSamples
  };
}

function printTextReport(report) {
  console.log('Apple normal status evidence audit');
  console.log('==================================');
  console.log(`Generated at: ${report.checkedAt}`);
  console.log(
    'Mode: read-only. No database rows, tasks, status checks, logs, or env files were changed.'
  );
  console.log(`Database target: ${report.databaseTarget}`);
  console.log('Env precedence: inherited process env > selected env file > .env.');
  for (const item of report.envLoadReports) {
    console.log(
      `Loaded ${item.path}: ${item.exists ? `${item.appliedCount}/${item.keyCount} keys applied` : 'missing'}${
        item.preservedInheritedCount
          ? `, ${item.preservedInheritedCount} inherited keys preserved`
          : ''
      }`
    );
  }
  console.log('');
  console.log(`Normal Apple IDs: ${report.normalAccountCount}`);
  console.log(`Verified by official evidence: ${report.verifiedCount}`);
  console.log(`Needs review: ${report.needsReviewCount}`);
  console.log(
    `Evidence sources: status_check=${report.evidenceCounts.status_check}, automation_task=${report.evidenceCounts.automation_task}`
  );

  if (report.needsReviewSamples.length) {
    console.log('');
    console.log(`Sample needs review (${report.needsReviewSamples.length}):`);
    for (const item of report.needsReviewSamples) {
      console.log(
        `- ${item.appleIdMasked} | id=${item.id} | ${item.region}/${item.currency} | latestStatusCheck=${item.latestStatusCheckId ?? '-'} | latestTask=${item.latestAutomationTaskId ?? '-'}`
      );
    }
  }

  console.log('');
  if (report.needsReviewCount > 0) {
    console.log(
      'Next action: run Apple official status checks for the sampled accounts, or manually verify on Apple official pages and write applePageEvidence before keeping them normal.'
    );
  } else {
    console.log(
      'All normal Apple IDs in this database have official evidence according to this audit.'
    );
  }
}

function formatAuditError(error) {
  const message =
    error instanceof Error
      ? error.message
      : String(error || 'Apple normal status evidence audit failed');
  const databaseHost = message.match(/Can't reach database server at `([^`]+)`/);
  if (databaseHost) {
    return `Database unavailable at ${databaseHost[1]}; no Apple accounts were read and no data was changed.`;
  }
  return (
    message
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) || 'Apple normal status evidence audit failed'
  );
}

async function main() {
  const { args, flags } = parseArgs(process.argv.slice(2));
  if (flags.has('help') || flags.has('h')) {
    usage();
    return;
  }

  const strict = flags.has('strict') || process.env.APPLE_NORMAL_EVIDENCE_AUDIT_STRICT === 'true';
  const json = flags.has('json');
  const envFile =
    args.get('env-file') ?? process.env.APPLE_NORMAL_EVIDENCE_AUDIT_ENV_FILE ?? '.env';
  const sampleSize = getPositiveInteger(args.get('sample-size'), 20, 0);
  const pageSize = getPositiveInteger(args.get('page-size'), 200);

  loadEnvFile('.env');
  if (envFile !== '.env') {
    loadEnvFile(envFile, { overrideLoaded: true });
  }

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing. Configure .env or pass --env-file.');
  }

  const prisma = new PrismaClient();
  try {
    const scan = await scanNormalAccounts(prisma, { pageSize, sampleSize });
    const report = {
      ok: scan.needsReviewCount === 0,
      readOnly: true,
      strict,
      checkedAt: new Date().toISOString(),
      databaseTarget: getDatabaseTarget(process.env.DATABASE_URL),
      envLoadReports,
      ...scan
    };

    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printTextReport(report);
    }

    if (strict && !report.ok) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(formatAuditError(error));
  process.exit(1);
});
