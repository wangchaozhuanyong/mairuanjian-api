#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const defaultEnvFile = process.env.PROD_ENV_FILE ?? '.env.production';
const allowedModes = new Set(['semi_auto', 'full_auto']);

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
      continue;
    }
  }

  return { args, flags };
}

function usage() {
  console.log(`Usage:
  npm run prod:env:set-mode
  npm run prod:env:set-mode -- --mode=semi_auto
  npm run prod:env:set-mode -- --mode=full_auto
  npm run prod:env:set-mode -- --dry-run --mode=semi_auto

Options:
  --mode=MODE      semi_auto or full_auto. Defaults to semi_auto
  --env-file=PATH  Optional env file path. Defaults to PROD_ENV_FILE or .env.production
  --dry-run        Validate and show changed key without writing

Notes:
  --mode=full_auto first validates a candidate env file with prod:env:check,
  then runs the full automation readiness gate against the same candidate env.
  It will refuse to write unless automation:full-ready passes.
`);
}

function normalizeMode(value) {
  const mode = value || 'semi_auto';
  if (!allowedModes.has(mode)) {
    throw new Error('mode must be semi_auto or full_auto');
  }
  return mode;
}

function replaceOrAppendLine(content, key, value) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${escapedKey}=.*$`, 'm');

  if (pattern.test(content)) {
    return content.replace(pattern, line);
  }

  const suffix = content.endsWith('\n') ? '' : '\n';
  return `${content}${suffix}${line}\n`;
}

function parseEnvContent(content) {
  const values = {};
  for (const rawLine of content.split(/\r?\n/)) {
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
    values[key] = value;
  }
  return values;
}

function redactOutput(value) {
  return value
    .replace(/((?:[?&]|\b)(?:token|secret|password|key)=)[^&\s]+/gi, '$1***')
    .replace(/((?:postgres|postgresql|mysql|redis):\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@')
    .replace(/((?:https?|socks5?):\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@');
}

function summarizeReadinessFailure(output) {
  const text = output.trim();
  if (!text.startsWith('{')) return tail(redactOutput(text), 4000);

  try {
    const parsed = JSON.parse(text);
    const failedSections = Array.isArray(parsed.failedSections)
      ? parsed.failedSections
          .map((section) =>
            section && typeof section.title === 'string'
              ? `- ${section.title}: ${section.nextAction ?? 'fix and rerun automation:full-ready'}`
              : null
          )
          .filter(Boolean)
      : [];
    if (failedSections.length) return failedSections.join('\n');
    if (typeof parsed.message === 'string') return parsed.message;
  } catch {
    // Fall through to redacted tail output.
  }

  return tail(redactOutput(text), 4000);
}

function tail(value, maxLength) {
  if (value.length <= maxLength) return value;
  return value.slice(value.length - maxLength);
}

function validateCandidateEnvPrerequisites(tempEnvFile) {
  const result = spawnSync(process.execPath, ['scripts/validate-production-env.mjs', tempEnvFile], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: {
      ...process.env,
      VALIDATE_PRODUCTION_ENV_EFFECTIVE: 'false'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  if (result.status === 0) return;

  const output = `${result.stderr || result.stdout || ''}`
    .replaceAll(tempEnvFile, 'candidate .env.production')
    .trim();
  throw new Error(
    [
      'Refusing to set FIRST_RELEASE_MODE=full_auto because the candidate production env does not pass full-auto prerequisites.',
      output,
      'Fix the listed APPLE_WEB_CHECK_*, APPLE_ACTION_WORKER_* and APPLE_BALANCE_WORKER_* items first, then rerun this command.'
    ]
      .filter(Boolean)
      .join('\n')
  );
}

function validateCandidateReadiness(content, tempEnvFile) {
  const candidateEnv = parseEnvContent(content);
  const result = spawnSync(process.execPath, ['scripts/full-automation-readiness.mjs', '--json'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: {
      ...process.env,
      ...candidateEnv,
      PROD_ENV_FILE: tempEnvFile
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  if (result.status === 0) return;

  const output = `${result.stdout || result.stderr || ''}`.replaceAll(
    tempEnvFile,
    'candidate .env.production'
  );
  throw new Error(
    [
      'Refusing to set FIRST_RELEASE_MODE=full_auto because automation:full-ready did not pass for the candidate production env.',
      summarizeReadinessFailure(output),
      'Fix every failed readiness section in the production or production-equivalent environment, then rerun this command.'
    ]
      .filter(Boolean)
      .join('\n')
  );
}

function validateCandidateFullAuto(content) {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'apple-prod-release-mode-'));
  const tempEnvFile = path.join(tempDir, 'candidate.env.production');

  try {
    writeFileSync(tempEnvFile, content, { encoding: 'utf8', mode: 0o600 });
    validateCandidateEnvPrerequisites(tempEnvFile);
    validateCandidateReadiness(content, tempEnvFile);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function main() {
  const { args, flags } = parseArgs(process.argv.slice(2));
  if (flags.has('help') || flags.has('h')) {
    usage();
    return;
  }

  const envFile = args.get('env-file') ?? defaultEnvFile;
  const mode = normalizeMode(args.get('mode'));
  const dryRun = flags.has('dry-run');

  if (!existsSync(envFile)) {
    throw new Error(`Missing ${envFile}. Run npm run prod:env:init first.`);
  }

  const original = readFileSync(envFile, 'utf8');
  const next = replaceOrAppendLine(original, 'FIRST_RELEASE_MODE', mode);

  if (mode === 'full_auto') {
    validateCandidateFullAuto(next);
  }

  console.log(`Production release mode ${dryRun ? 'validated' : 'applied'} for ${envFile}.`);
  console.log(`FIRST_RELEASE_MODE=${mode}`);

  if (dryRun) {
    console.log('Dry run only. No file was changed.');
    return;
  }

  writeFileSync(envFile, next, { encoding: 'utf8', mode: 0o600 });
  console.log('Only FIRST_RELEASE_MODE was updated. Secrets were not printed.');
  console.log('Run npm run prod:env:review next.');
}

try {
  main();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Failed to update production release mode'
  );
  console.error('Run npm run prod:env:set-mode -- --help for usage.');
  process.exit(1);
}
