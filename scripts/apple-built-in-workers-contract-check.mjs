#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const checks = [
  {
    title: 'Built-in Apple Action Worker Contract',
    args: ['scripts/apple-action-worker-contract-check.mjs', '--strict'],
    env: {
      APPLE_ACTION_WORKER_COMMAND: process.execPath,
      APPLE_ACTION_WORKER_ARGS: JSON.stringify(['scripts/apple-action-worker.mjs']),
      APPLE_ACTION_WORKER_STRICT: 'true'
    }
  },
  {
    title: 'Built-in Apple Balance Worker Contract',
    args: ['scripts/apple-balance-worker-contract-check.mjs', '--strict'],
    env: {
      APPLE_BALANCE_WORKER_COMMAND: process.execPath,
      APPLE_BALANCE_WORKER_ARGS: JSON.stringify(['scripts/apple-account-balance-worker.mjs']),
      APPLE_BALANCE_WORKER_STRICT: 'true'
    }
  }
];

function printHeader() {
  console.log('Built-in Apple workers contract check');
  console.log('=====================================');
  console.log(`Generated at: ${new Date().toISOString()}`);
  console.log(
    'Mode: protocol-only check for repository-provided Apple worker starters. No files, database rows, Apple pages, platform APIs, notifications, commits, or pushes are changed.'
  );
  console.log(
    'These checks use synthetic contract payloads. Passing them does not prove Apple login, balance lookup, topup, cancellation, phone, security, renewal, or platform automation is production-ready.'
  );
}

function runCheck(check) {
  console.log();
  console.log(`== ${check.title} ==`);
  const result = spawnSync(process.execPath, check.args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...check.env }
  });

  if (result.stdout.trim()) console.log(result.stdout.trimEnd());
  if (result.stderr.trim()) console.log(result.stderr.trimEnd());
  if (result.error) {
    console.log(result.error.message);
    return { title: check.title, ok: false, exitCode: null };
  }
  if (result.status !== 0) {
    console.log(`${check.title} exited with code ${result.status}.`);
    return { title: check.title, ok: false, exitCode: result.status };
  }
  return { title: check.title, ok: true, exitCode: result.status };
}

function printFooter(results) {
  const ok = results.every((result) => result.ok);
  console.log();
  console.log('Summary');
  console.log('-------');
  if (ok) {
    console.log('Built-in Apple worker contract checks passed.');
    console.log(
      'Next step: configure these workers only in a production-equivalent environment with Apple exit nodes, then run real test accounts and automation:full-ready.'
    );
    return;
  }

  console.log('Built-in Apple worker contract checks failed.');
  for (const result of results.filter((item) => !item.ok)) {
    console.log(`- ${result.title}: failed`);
  }
}

function main() {
  printHeader();
  const results = checks.map(runCheck);
  printFooter(results);
  if (results.some((result) => !result.ok)) process.exitCode = 1;
}

main();
