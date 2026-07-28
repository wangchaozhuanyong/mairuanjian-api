#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const strict = process.argv.includes('--strict');
const warnings = [];

const checks = [
  {
    title: 'Launch Status',
    command: process.execPath,
    args: ['scripts/launch-status.mjs'],
    required: true
  },
  {
    title: 'Release Blockers',
    command: process.execPath,
    args: ['scripts/release-blockers.mjs'],
    required: true,
    failOnBlockingItems: true
  },
  {
    title: 'Manual Gates',
    command: process.execPath,
    args: ['scripts/manual-gates-status.mjs', ...(strict ? ['--strict'] : [])],
    required: true
  },
  ...(strict
    ? [
        {
          title: 'Production Env Check',
          command: process.execPath,
          args: ['scripts/validate-production-env.mjs'],
          required: true
        },
        {
          title: 'Production Env Review Details',
          command: process.execPath,
          args: ['scripts/production-env-review.mjs'],
          required: false
        }
      ]
    : [
        {
          title: 'Production Env Review',
          command: process.execPath,
          args: ['scripts/production-env-review.mjs'],
          required: true
        }
      ]),
  {
    title: 'Manual Checklist Items',
    command: process.execPath,
    args: ['scripts/record-launch-checklist.mjs', '--list', '--effective', '--allow-unavailable'],
    required: false
  },
  {
    title: 'Automation Evidence Status',
    command: process.execPath,
    args: ['scripts/automation-evidence-status.mjs'],
    required: true
  },
  {
    title: 'Git Readiness Verbose',
    command: process.execPath,
    args: ['scripts/git-readiness.mjs', '--verbose'],
    required: true
  }
];

function printHeader() {
  console.log(strict ? 'First release readiness' : 'First release review');
  console.log(strict ? '=======================' : '====================');
  console.log(`Generated at: ${new Date().toISOString()}`);
  console.log(`Mode: ${strict ? 'strict readiness gate' : 'read-only review'}.`);
  console.log('No files, database rows, notifications, commits, or pushes are changed.');
  console.log();
  console.log('Reference docs:');
  console.log('- docs/FIRST_RELEASE_HANDOFF.md');
  console.log('- docs/ROADMAP_TO_LAUNCH.md');
  console.log('- docs/DEPLOYMENT.md');
  console.log();
}

function readBlockingItemCount(output) {
  const match = output.match(/Blocking items:\s*(\d+)/);
  if (match) return Number(match[1]);
  if (output.includes('No blocking item detected by this report.')) return 0;
  return null;
}

function runCheck(check) {
  console.log();
  console.log(`== ${check.title} ==`);
  const result = spawnSync(check.command, check.args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });

  if (result.stdout.trim()) {
    console.log(result.stdout.trimEnd());
  }
  if (result.stderr.trim()) {
    console.error(result.stderr.trimEnd());
  }

  if (result.error) {
    console.error(result.error.message);
    return false;
  }

  if (
    check.title === 'Automation Evidence Status' &&
    (result.stdout || '').includes('Overall: not passed')
  ) {
    warnings.push(
      strict
        ? 'Automation evidence did not pass. In semi_auto mode this can remain post-launch work, but release:ready does not prove Apple status/action/balance, historical normal Apple ID, or platform full automation is production-ready.'
        : 'Automation evidence did not pass. This review cannot be used to claim Apple status/action/balance, historical normal Apple ID, or platform full automation is production-ready.'
    );
  }

  if (result.status !== 0) {
    console.error(`${check.title} exited with code ${result.status}.`);
    return !check.required;
  }

  if (check.failOnBlockingItems) {
    const blockingItemCount = readBlockingItemCount(result.stdout || '');
    if (blockingItemCount === null) {
      console.error(
        'Release blockers output did not include a clear blocking status; release:ready cannot treat it as passed.'
      );
      return false;
    }
    if (blockingItemCount > 0) {
      console.error(
        `Release blockers reported ${blockingItemCount} blocking item(s); release:ready cannot pass while blockers remain.`
      );
      return false;
    }
  }

  return true;
}

function printFooter(ok) {
  console.log();
  console.log('Review summary');
  console.log('--------------');
  if (warnings.length) {
    console.log('Warnings:');
    for (const warning of warnings) {
      console.log(`- ${warning}`);
    }
    console.log();
  }
  if (!ok) {
    console.log(
      strict
        ? 'Release is not ready. Resolve the failed gates above before production.'
        : 'Release review failed before all required sections completed.'
    );
    return;
  }

  if (strict) {
    if (warnings.length) {
      console.log('Semi-auto release readiness gate passed with warnings.');
      console.log(
        'Production release can continue only as a semi-auto release; do not claim full automation until Apple, historical normal Apple ID, and platform automation evidence passes.'
      );
    } else {
      console.log('Release readiness gate passed.');
      console.log('Production release can continue to the deployment and smoke-test steps.');
    }
  } else {
    console.log('Release review command completed.');
    console.log('This does not mean production is ready if Manual Gates still says blocked.');
    console.log('Before production, resolve any blocked Manual Gates shown above.');
  }
}

function main() {
  printHeader();
  const results = checks.map(runCheck);
  const ok = results.every(Boolean);
  printFooter(ok);
  if (!ok) process.exitCode = 1;
}

main();
