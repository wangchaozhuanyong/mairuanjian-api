#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname, resolve } from 'node:path';
import { lookup } from 'node:dns/promises';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const jsonMode = process.argv.includes('--json');
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];
const timeoutMs = Number(process.env.PROD_DB_DIAGNOSTICS_TIMEOUT_MS || 5000);
const checks = [];

function log(...args) {
  if (!jsonMode) console.log(...args);
}

function parseEnvFile(path) {
  if (!existsSync(path)) return new Map();
  const values = new Map();
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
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
  log('Env precedence: inherited process env > .env.production > .env.');
  for (const report of envLoadReports) {
    log(
      `Loaded ${report.path}: ${report.exists ? `${report.appliedCount}/${report.keyCount} keys applied` : 'missing'}${
        report.preservedInheritedCount
          ? `, ${report.preservedInheritedCount} inherited keys preserved`
          : ''
      }`
    );
  }
}

function redactUrl(value) {
  if (!value) return value;
  try {
    const url = new URL(value);
    if (url.username) url.username = '***';
    if (url.password) url.password = '***';
    return url.toString();
  } catch {
    return '[invalid-url-redacted]';
  }
}

function sanitizeMessage(value) {
  const text = String(value || '');
  const databaseUrl = process.env.DATABASE_URL;
  return text
    .replaceAll(databaseUrl || '__missing_database_url__', redactUrl(databaseUrl || ''))
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgresql://***:***@');
}

async function checkDns(host) {
  try {
    const addresses = await lookup(host, { all: true });
    return {
      ok: addresses.length > 0,
      addresses: addresses.map((item) => ({
        family: item.family,
        address: item.address
      }))
    };
  } catch (error) {
    return {
      ok: false,
      errorCode: error?.code ?? 'DNS_ERROR',
      message: sanitizeMessage(error?.message)
    };
  }
}

function checkTcp(host, port) {
  return new Promise((resolveResult) => {
    const startedAt = Date.now();
    const socket = createConnection({ host, port, timeout: timeoutMs });
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolveResult({
        ...result,
        latencyMs: Date.now() - startedAt
      });
    };
    socket.once('connect', () => finish({ ok: true }));
    socket.once('timeout', () => finish({ ok: false, errorCode: 'TIMEOUT' }));
    socket.once('error', (error) =>
      finish({
        ok: false,
        errorCode: error?.code ?? 'TCP_ERROR',
        message: sanitizeMessage(error?.message)
      })
    );
  });
}

async function checkPrisma() {
  const startedAt = Date.now();
  try {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    try {
      await prisma.$queryRaw`SELECT 1`;
      return {
        ok: true,
        latencyMs: Date.now() - startedAt
      };
    } finally {
      await prisma.$disconnect();
    }
  } catch (error) {
    return {
      ok: false,
      errorCode: error?.code ?? 'PRISMA_ERROR',
      message: sanitizeMessage(error?.message),
      latencyMs: Date.now() - startedAt
    };
  }
}

function getGitBranch() {
  const result = spawnSync('git', ['branch', '--show-current'], {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

function addCheck(key, label, status, message, details = {}) {
  checks.push({
    key,
    label,
    status,
    message: sanitizeMessage(message),
    ...details,
    nextActions: Array.isArray(details.nextActions)
      ? details.nextActions.map((item) => sanitizeMessage(item)).filter(Boolean)
      : []
  });
}

function printJsonSummary({ ok, checkedAt, gitBranch, databaseTarget = null }) {
  console.log(
    JSON.stringify(
      {
        ok,
        status: ok ? 'normal' : 'error',
        checkedAt,
        mode: 'readonly_production_database_diagnostics',
        envPrecedence: 'inherited process env > .env.production > .env',
        envFiles: envLoadReports,
        gitBranch,
        databaseTarget,
        checks
      },
      null,
      2
    )
  );
}

async function main() {
  loadReleaseEnv();

  const checkedAt = new Date().toISOString();
  const gitBranch = getGitBranch() ?? 'unknown';
  let ok = false;
  let databaseTarget = null;

  log('Production database diagnostics');
  log('===============================');
  printEnvLoadSummary();
  log(`Git branch: ${gitBranch}`);

  if (!process.env.DATABASE_URL) {
    addCheck('database_url', 'DATABASE_URL', 'error', 'DATABASE_URL is missing', {
      nextActions: [
        '在生产服务器或 CI 的环境变量中配置 DATABASE_URL。',
        '配置后重新运行 npm run prod:db:diagnose -- --json 和 npm run automation:full-ready。'
      ]
    });
    log('DATABASE_URL: missing');
    if (jsonMode) printJsonSummary({ ok, checkedAt, gitBranch, databaseTarget });
    process.exitCode = 1;
    return;
  }

  let url;
  try {
    url = new URL(process.env.DATABASE_URL);
  } catch (error) {
    addCheck(
      'database_url',
      'DATABASE_URL',
      'error',
      `DATABASE_URL is invalid: ${error?.message}`,
      {
        nextActions: [
          '修正 DATABASE_URL 格式，必须是合法 PostgreSQL 连接串。',
          '确认连接串没有 shell 转义错误、缺少协议、缺少 host 或端口填写错误。'
        ]
      }
    );
    log('DATABASE_URL: invalid');
    log(`error: ${sanitizeMessage(error?.message)}`);
    if (jsonMode) printJsonSummary({ ok, checkedAt, gitBranch, databaseTarget });
    process.exitCode = 1;
    return;
  }

  const host = url.hostname;
  const port = Number(url.port || 5432);
  databaseTarget = `${url.protocol.replace(':', '')}://${host}:${port}${url.pathname}`;
  addCheck('database_url', 'DATABASE_URL', 'normal', 'DATABASE_URL 已配置并可解析目标地址', {
    databaseTarget
  });
  log(`Database target: ${databaseTarget}`);

  const dns = await checkDns(host);
  log(`DNS lookup: ${dns.ok ? 'passed' : 'failed'}`);
  if (dns.ok) {
    addCheck('dns_lookup', 'DNS 解析', 'normal', `DNS 解析成功：${dns.addresses.length} 个地址`, {
      addresses: dns.addresses
    });
    log(
      `DNS addresses: ${dns.addresses.map((item) => `${item.address}/IPv${item.family}`).join(', ')}`
    );
  } else {
    addCheck(
      'dns_lookup',
      'DNS 解析',
      'error',
      `${dns.errorCode}${dns.message ? ` | ${dns.message}` : ''}`,
      {
        nextActions: [
          '在生产服务器或 CI 网络中重新运行 npm run prod:db:diagnose -- --json，确认不是本机 DNS 限制。',
          `确认数据库域名 ${host} 在当前网络可解析；若使用 Supabase/云数据库，检查项目是否暂停、域名是否正确、防火墙或 DNS 出口是否被拦截。`
        ]
      }
    );
    log(`DNS error: ${dns.errorCode}${dns.message ? ` | ${dns.message}` : ''}`);
    if (jsonMode) printJsonSummary({ ok, checkedAt, gitBranch, databaseTarget });
    process.exitCode = 1;
    return;
  }

  const tcp = await checkTcp(host, port);
  log(`TCP connect: ${tcp.ok ? 'passed' : 'failed'} (${tcp.latencyMs}ms)`);
  if (!tcp.ok) {
    addCheck(
      'tcp_connect',
      'TCP 连接',
      'error',
      `${tcp.errorCode}${tcp.message ? ` | ${tcp.message}` : ''}`,
      {
        latencyMs: tcp.latencyMs,
        nextActions: [
          `确认当前网络可以访问 ${host}:${port}。`,
          '检查云数据库防火墙、VPC/安全组、Supabase 网络策略、数据库端口和 SSL 入口配置。'
        ]
      }
    );
    log(`TCP error: ${tcp.errorCode}${tcp.message ? ` | ${tcp.message}` : ''}`);
    if (jsonMode) printJsonSummary({ ok, checkedAt, gitBranch, databaseTarget });
    process.exitCode = 1;
    return;
  }
  addCheck('tcp_connect', 'TCP 连接', 'normal', `TCP 连接成功 (${tcp.latencyMs}ms)`, {
    latencyMs: tcp.latencyMs
  });

  const prisma = await checkPrisma();
  log(`Prisma SELECT 1: ${prisma.ok ? 'passed' : 'failed'} (${prisma.latencyMs}ms)`);
  if (!prisma.ok) {
    addCheck(
      'prisma_select_1',
      'Prisma SELECT 1',
      'error',
      `${prisma.errorCode}${prisma.message ? ` | ${prisma.message}` : ''}`,
      {
        latencyMs: prisma.latencyMs,
        nextActions: [
          'TCP 已通但 Prisma 查询失败，请检查 DATABASE_URL 的用户名、密码、数据库名、SSL 参数和用户权限。',
          '修复后重新运行 npm run prod:db:diagnose -- --json，再运行 automation:evidence-status:strict。'
        ]
      }
    );
    log(`Prisma error: ${prisma.errorCode}${prisma.message ? ` | ${prisma.message}` : ''}`);
    if (jsonMode) printJsonSummary({ ok, checkedAt, gitBranch, databaseTarget });
    process.exitCode = 1;
    return;
  }
  addCheck(
    'prisma_select_1',
    'Prisma SELECT 1',
    'normal',
    `Prisma SELECT 1 成功 (${prisma.latencyMs}ms)`,
    { latencyMs: prisma.latencyMs }
  );

  ok = true;
  log('Overall: passed');
  if (jsonMode) printJsonSummary({ ok, checkedAt, gitBranch, databaseTarget });
}

await main();
