#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  chmodSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { finished } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const LEGACY_TABLES = [
  'customers',
  'source_platforms',
  'apple_account_source_channels',
  'message_templates',
  'apple_accounts',
  'apple_balance_topups',
  'apple_balance_consumptions',
  'apple_balance_adjustments',
  'apple_account_status_checks',
  'apple_services',
  'apple_official_price_sources',
  'apple_official_price_snapshots',
  'apple_service_region_prices',
  'apple_price_change_reviews',
  'apple_official_price_check_batches',
  'apple_official_price_check_batch_items',
  'apple_service_platform_mappings',
  'code_services',
  'code_platform_mappings',
  'code_platform_orders',
  'code_delivery_logs',
  'code_after_sales',
  'code_refund_records',
  'redeem_code_batches',
  'redeem_codes',
  'apple_orders',
  'service_activations',
  'apple_account_locks',
  'renewal_tasks',
  'apple_account_action_plans',
  'apple_account_action_plan_items',
  'automation_tasks',
  'automation_task_batches',
  'automation_task_logs'
];

const SHARED_TABLES = [
  '_prisma_migrations',
  'users',
  'notification_channels',
  'telegram_configs',
  'notification_rules',
  'notification_templates',
  'notification_logs',
  'login_logs',
  'active_sessions',
  'security_settings',
  'ip_whitelists',
  'sensitive_access_logs',
  'sensitive_access_approvals',
  'backup_jobs',
  'restore_jobs',
  'data_import_jobs',
  'data_export_jobs',
  'recycle_bin_records',
  'system_parameters',
  'user_table_views',
  'data_dictionaries',
  'data_cleanup_jobs',
  'duplicate_merge_jobs',
  'system_health_snapshots',
  'queue_status_logs',
  'cron_job_logs',
  'platform_sync_logs',
  'error_logs',
  'app_announcements',
  'maintenance_windows',
  'feature_flags',
  'app_versions',
  'roles',
  'permissions',
  'user_roles',
  'role_permissions',
  'audit_logs',
  'attachments'
];

const V2_TABLE_PREFIX = 'id_business_v2_';
const ATTACHMENT_CONTAINERS = ['ai-api-1', 'apple-business-prod-api-1'];
const inheritedEnvKeys = new Set(Object.keys(process.env));
const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const outputDir = resolve(
  rootDir,
  getArgValue('--output-dir') || process.env.V2806_ARCHIVE_OUTPUT_DIR || '.runtime/v2806'
);
const backupPath = resolve(outputDir, `application-public-${timestamp}.dump`);
const reportPath = resolve(outputDir, `v2806-archive-report-${timestamp}.json`);
const checksumPath = `${backupPath}.sha256`;
const keepRestoreDatabase = process.argv.includes('--keep-restore-database');
const jsonMode = process.argv.includes('--json');
const report = {
  stage: 'V2806',
  startedAt: new Date().toISOString(),
  completedAt: null,
  source: null,
  git: null,
  freeze: null,
  classification: null,
  backup: null,
  attachments: null,
  sourceIntegrity: null,
  restoreDrill: null,
  runtimeTopology: null,
  archiveEvidencePassed: false,
  v2806Complete: false,
  blockingReasons: [],
  error: null
};

function getArgValue(name) {
  const direct = process.argv.find((arg) => arg.startsWith(`${name}=`));
  return direct ? direct.slice(name.length + 1) : null;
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
  for (const [key, value] of parseEnvFile(path).entries()) {
    if (process.env[key] === undefined || (overrideLoaded && !inheritedEnvKeys.has(key))) {
      process.env[key] = value;
    }
  }
}

function loadReleaseEnv() {
  loadEnvFile('.env');
  loadEnvFile('.env.production', { overrideLoaded: true });
}

function sanitizeMessage(value) {
  const text = String(value || '');
  const databaseUrl = process.env.DATABASE_URL || '';
  return text
    .replaceAll(databaseUrl, databaseUrl ? '[DATABASE_URL_REDACTED]' : '')
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgresql://***:***@')
    .slice(0, 4000);
}

function databaseTarget(url) {
  return `postgresql://${url.hostname}:${url.port || '5432'}/${url.pathname.replace(/^\//, '')}`;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} failed (${result.status ?? 'unknown'}): ${sanitizeMessage(result.stderr)}`
    );
  }
  return String(result.stdout || '').trim();
}

function gitValue(args) {
  return run('git', args);
}

function sha256File(path) {
  const hash = createHash('sha256');
  hash.update(readFileSync(path));
  return hash.digest('hex');
}

function quoteIdentifier(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function buildCatalogSql(tables) {
  return tables
    .map(
      (table) => `
        SELECT
          '${table}'::text AS "tableName",
          COUNT(*)::text AS "rowCount",
          md5(
            COUNT(*)::text || ':' ||
            COALESCE(SUM(hashtextextended(row_to_json(t)::text, 0)::numeric)::text, '0')
          ) AS checksum
        FROM public.${quoteIdentifier(table)} AS t`
    )
    .join('\nUNION ALL\n');
}

function normalizeCatalog(rows) {
  return rows
    .map((row) => ({
      tableName: String(row.tableName),
      rowCount: String(row.rowCount),
      checksum: String(row.checksum)
    }))
    .sort((left, right) => left.tableName.localeCompare(right.tableName));
}

async function collectSourceIntegrity(prisma, tables) {
  const catalog = normalizeCatalog(await prisma.$queryRawUnsafe(buildCatalogSql(tables)));
  const foreignKeys = await prisma.$queryRawUnsafe(`
    SELECT
      con.conname AS "constraintName",
      source.relname AS "sourceTable",
      target.relname AS "targetTable",
      con.convalidated AS validated
    FROM pg_constraint con
    JOIN pg_class source ON source.oid = con.conrelid
    JOIN pg_namespace source_ns ON source_ns.oid = source.relnamespace
    JOIN pg_class target ON target.oid = con.confrelid
    WHERE con.contype = 'f'
      AND source_ns.nspname = 'public'
    ORDER BY source.relname, con.conname
  `);
  const triggers = await prisma.$queryRawUnsafe(`
    SELECT event_object_table AS "tableName", trigger_name AS "triggerName"
    FROM information_schema.triggers
    WHERE trigger_schema = 'public'
    ORDER BY event_object_table, trigger_name
  `);
  return {
    catalog,
    catalogFingerprint: createHash('sha256').update(JSON.stringify(catalog)).digest('hex'),
    foreignKeyCount: foreignKeys.length,
    invalidForeignKeyCount: foreignKeys.filter((item) => !item.validated).length,
    foreignKeys,
    triggerCount: triggers.length,
    triggers
  };
}

async function dumpDatabase(databaseUrl, serverMajor) {
  const url = new URL(databaseUrl);
  const image = `postgres:${serverMajor}-alpine`;
  mkdirSync(outputDir, { recursive: true });
  const output = createWriteStream(backupPath, { mode: 0o600 });
  const stderr = [];
  const child = spawn(
    'docker',
    [
      'run',
      '--rm',
      '--network',
      'host',
      '-e',
      'PGPASSWORD',
      '-e',
      'PGSSLMODE',
      image,
      'pg_dump',
      '-h',
      url.hostname,
      '-p',
      url.port || '5432',
      '-U',
      decodeURIComponent(url.username),
      '-d',
      url.pathname.replace(/^\//, ''),
      '--format=custom',
      '--compress=6',
      '--no-owner',
      '--no-acl',
      '--schema=public'
    ],
    {
      cwd: rootDir,
      env: {
        ...process.env,
        PGPASSWORD: decodeURIComponent(url.password),
        PGSSLMODE: url.searchParams.get('sslmode') || 'require'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  child.stdout.pipe(output);
  child.stderr.on('data', (chunk) => {
    if (stderr.join('').length < 8000) stderr.push(String(chunk));
  });
  const [status] = await Promise.all([
    new Promise((resolveStatus, reject) => {
      child.once('error', reject);
      child.once('close', resolveStatus);
    }),
    finished(output)
  ]);
  if (status !== 0) {
    rmSync(backupPath, { force: true });
    throw new Error(`pg_dump failed (${status}): ${sanitizeMessage(stderr.join(''))}`);
  }
  chmodSync(backupPath, 0o600);
  const checksum = sha256File(backupPath);
  writeFileSync(checksumPath, `${checksum}  ${backupPath.split('/').at(-1)}\n`, { mode: 0o600 });
  return {
    path: backupPath,
    checksumPath,
    sha256: checksum,
    sizeBytes: statSync(backupPath).size,
    format: 'PostgreSQL custom',
    scope: 'complete application schema and data in public',
    providerManagedSchemasExcluded: true,
    dockerImage: image
  };
}

function queryRestoreContainer(containerName, databaseName, sql) {
  const result = spawnSync(
    'docker',
    [
      'exec',
      '-i',
      containerName,
      'psql',
      '-h',
      '127.0.0.1',
      '-U',
      'v2806',
      '-d',
      databaseName,
      '-At',
      '-F',
      '\t',
      '-v',
      'ON_ERROR_STOP=1'
    ],
    {
      cwd: rootDir,
      encoding: 'utf8',
      input: sql,
      stdio: ['pipe', 'pipe', 'pipe']
    }
  );
  if (result.status !== 0) {
    throw new Error(`restore SQL query failed: ${sanitizeMessage(result.stderr)}`);
  }
  return String(result.stdout || '').trim();
}

function parseRestoreCatalog(output) {
  if (!output) return [];
  return output.split(/\r?\n/).map((line) => {
    const [tableName, rowCount, checksum] = line.split('\t');
    return { tableName, rowCount, checksum };
  });
}

async function runRestoreDrill(backup, sourceIntegrity, serverMajor, expectedTables) {
  const suffix = timestamp
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 32);
  const containerName = `v2806-restore-${suffix}`;
  const databaseName = `v2806_restore_${suffix}`;
  const password = randomBytes(24).toString('base64url');
  const image = `postgres:${serverMajor}-alpine`;
  let containerStarted = false;
  let databaseCreated = false;
  try {
    run('docker', [
      'run',
      '-d',
      '--name',
      containerName,
      '-e',
      'POSTGRES_USER=v2806',
      '-e',
      `POSTGRES_PASSWORD=${password}`,
      '-e',
      'POSTGRES_DB=postgres',
      image
    ]);
    containerStarted = true;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const ready = spawnSync(
        'docker',
        ['exec', containerName, 'pg_isready', '-h', '127.0.0.1', '-U', 'v2806', '-d', 'postgres'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
      );
      if (ready.status === 0) break;
      await new Promise((resolveWait) => setTimeout(resolveWait, 500));
      if (attempt === 39) throw new Error('temporary restore PostgreSQL did not become ready');
    }
    run('docker', [
      'exec',
      containerName,
      'createdb',
      '-h',
      '127.0.0.1',
      '-U',
      'v2806',
      databaseName
    ]);
    databaseCreated = true;
    queryRestoreContainer(containerName, databaseName, 'DROP SCHEMA public CASCADE;');
    const restore = spawnSync(
      'docker',
      [
        'exec',
        '-i',
        containerName,
        'pg_restore',
        '-h',
        '127.0.0.1',
        '-U',
        'v2806',
        '-d',
        databaseName,
        '--no-owner',
        '--no-acl',
        '--exit-on-error'
      ],
      {
        cwd: rootDir,
        input: readFileSync(backup.path),
        maxBuffer: Math.max(10 * 1024 * 1024, backup.sizeBytes + 1024),
        stdio: ['pipe', 'pipe', 'pipe']
      }
    );
    if (restore.status !== 0) {
      throw new Error(`pg_restore failed: ${sanitizeMessage(restore.stderr)}`);
    }
    const restoredCatalog = normalizeCatalog(
      parseRestoreCatalog(
        queryRestoreContainer(containerName, databaseName, buildCatalogSql(expectedTables))
      )
    );
    const sourceByTable = new Map(sourceIntegrity.catalog.map((item) => [item.tableName, item]));
    const mismatches = restoredCatalog
      .filter((item) => {
        const source = sourceByTable.get(item.tableName);
        return !source || source.rowCount !== item.rowCount || source.checksum !== item.checksum;
      })
      .map((item) => ({
        tableName: item.tableName,
        source: sourceByTable.get(item.tableName) || null,
        restored: item
      }));
    const restoredForeignKeySummary = queryRestoreContainer(
      containerName,
      databaseName,
      `
        SELECT
          COUNT(*)::text,
          COUNT(*) FILTER (WHERE NOT convalidated)::text
        FROM pg_constraint con
        JOIN pg_namespace ns ON ns.oid = con.connamespace
        WHERE con.contype = 'f' AND ns.nspname = 'public';
      `
    ).split('\t');
    const restoredTriggerCount = Number(
      queryRestoreContainer(
        containerName,
        databaseName,
        `
          SELECT COUNT(*)::text
          FROM information_schema.triggers
          WHERE trigger_schema = 'public';
        `
      )
    );
    const restoredFingerprint = createHash('sha256')
      .update(JSON.stringify(restoredCatalog))
      .digest('hex');
    return {
      passed:
        mismatches.length === 0 &&
        restoredCatalog.length === expectedTables.length &&
        Number(restoredForeignKeySummary[1] || 0) === 0 &&
        Number(restoredForeignKeySummary[0] || 0) === sourceIntegrity.foreignKeyCount &&
        restoredTriggerCount === sourceIntegrity.triggerCount,
      databaseName,
      databaseRetained: keepRestoreDatabase,
      restoredTableCount: restoredCatalog.length,
      restoredCatalogFingerprint: restoredFingerprint,
      sourceCatalogFingerprint: sourceIntegrity.catalogFingerprint,
      tableMismatchCount: mismatches.length,
      tableMismatches: mismatches,
      foreignKeyCount: Number(restoredForeignKeySummary[0] || 0),
      invalidForeignKeyCount: Number(restoredForeignKeySummary[1] || 0),
      triggerCount: restoredTriggerCount
    };
  } finally {
    if (containerStarted && !keepRestoreDatabase) {
      if (databaseCreated) {
        spawnSync(
          'docker',
          [
            'exec',
            containerName,
            'dropdb',
            '-h',
            '127.0.0.1',
            '-U',
            'v2806',
            '--if-exists',
            databaseName
          ],
          { stdio: 'ignore' }
        );
      }
      spawnSync('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
    }
  }
}

function inspectAttachmentContainer(containerName) {
  const exists = spawnSync('docker', ['inspect', containerName], { stdio: 'ignore' }).status === 0;
  if (!exists) return { containerName, exists: false };
  const volumeName = run('docker', [
    'inspect',
    '-f',
    '{{range .Mounts}}{{if eq .Destination "/app/uploads"}}{{.Name}}{{end}}{{end}}',
    containerName
  ]);
  const inventoryProgram = `
    const fs = require('fs');
    const path = require('path');
    const crypto = require('crypto');
    const rows = [];
    function walk(dir) {
      if (!fs.existsSync(dir)) return;
      for (const name of fs.readdirSync(dir)) {
        const file = path.join(dir, name);
        const stat = fs.lstatSync(file);
        if (stat.isDirectory()) walk(file);
        else if (stat.isFile()) {
          rows.push({
            size: stat.size,
            hash: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
          });
        }
      }
    }
    walk('/app/uploads');
    rows.sort((a, b) => a.hash.localeCompare(b.hash) || a.size - b.size);
    process.stdout.write(JSON.stringify({
      fileCount: rows.length,
      sizeBytes: rows.reduce((sum, row) => sum + row.size, 0),
      aggregateSha256: crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex')
    }));
  `;
  const output = run('docker', ['exec', containerName, 'node', '-e', inventoryProgram]);
  return {
    containerName,
    exists: true,
    volumeName: volumeName || null,
    ...JSON.parse(output)
  };
}

function inspectRuntimeTopology(effectiveDatabaseTarget) {
  const containers = ATTACHMENT_CONTAINERS.map((containerName) => {
    const inspected = spawnSync('docker', ['inspect', containerName], { stdio: 'ignore' });
    if (inspected.status !== 0) return { containerName, exists: false };
    const target = run('docker', [
      'exec',
      containerName,
      'node',
      '-e',
      "const u=new URL(process.env.DATABASE_URL); console.log(`${u.hostname}:${u.port||'5432'}/${u.pathname.replace(/^\\//,'')}`)"
    ]);
    return {
      containerName,
      exists: true,
      databaseTarget: target
    };
  });
  return {
    effectiveReleaseDatabaseTarget: effectiveDatabaseTarget,
    localApiContainers: containers,
    splitTargetDetected: containers.some(
      (item) => item.exists && !effectiveDatabaseTarget.includes(item.databaseTarget)
    )
  };
}

function writeReport() {
  mkdirSync(outputDir, { recursive: true });
  report.completedAt = new Date().toISOString();
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  chmodSync(reportPath, 0o600);
}

async function main() {
  loadReleaseEnv();
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const sourceUrl = new URL(process.env.DATABASE_URL);
  const effectiveTarget = databaseTarget(sourceUrl);
  const prisma = new PrismaClient();
  try {
    const serverRows = await prisma.$queryRawUnsafe(`
      SELECT
        current_setting('server_version') AS "serverVersion",
        current_setting('server_version_num') AS "serverVersionNumber",
        current_database() AS "databaseName"
    `);
    const server = serverRows[0];
    const serverMajor = String(server.serverVersionNumber).slice(0, 2);
    report.source = {
      databaseTarget: effectiveTarget,
      databaseName: server.databaseName,
      serverVersion: server.serverVersion,
      envPrecedence: 'inherited process env > .env.production > .env'
    };
    report.git = {
      branch: gitValue(['branch', '--show-current']),
      commit: gitValue(['rev-parse', 'HEAD']),
      dirtyFileCount: gitValue(['status', '--porcelain']).split(/\r?\n/).filter(Boolean).length
    };
    report.freeze = {
      preparedAt: report.startedAt,
      explicitlyEnabledInEffectiveEnv: process.env.LEGACY_BUSINESS_READ_ONLY === 'true',
      configuredFrozenAt: process.env.LEGACY_BUSINESS_FROZEN_AT || null,
      deployedInstanceVerified: false,
      status: 'prepared_not_deployed'
    };
    report.runtimeTopology = inspectRuntimeTopology(effectiveTarget);

    const sourceTables = (
      await prisma.$queryRawUnsafe(`
        SELECT tablename AS "tableName"
        FROM pg_tables
        WHERE schemaname = 'public'
        ORDER BY tablename
      `)
    ).map((item) => String(item.tableName));
    const v2Tables = sourceTables.filter((table) => table.startsWith(V2_TABLE_PREFIX));
    const classified = new Set([...LEGACY_TABLES, ...SHARED_TABLES, ...v2Tables]);
    const unknownTables = sourceTables.filter((table) => !classified.has(table));
    const missingLegacyTables = LEGACY_TABLES.filter((table) => !sourceTables.includes(table));
    const missingSharedTables = SHARED_TABLES.filter((table) => !sourceTables.includes(table));
    report.classification = {
      publicTableCount: sourceTables.length,
      legacyTables: LEGACY_TABLES,
      legacyTableCount: LEGACY_TABLES.length,
      sharedTables: SHARED_TABLES,
      sharedTableCount: SHARED_TABLES.length,
      v2Tables,
      v2TableCount: v2Tables.length,
      unknownTables,
      missingLegacyTables,
      missingSharedTables,
      passed:
        unknownTables.length === 0 &&
        missingLegacyTables.length === 0 &&
        missingSharedTables.length === 0
    };
    report.sourceIntegrity = await collectSourceIntegrity(prisma, sourceTables);
    report.attachments = {
      databaseMetadata: report.sourceIntegrity.catalog.find(
        (item) => item.tableName === 'attachments'
      ),
      localRuntimeVolumes: ATTACHMENT_CONTAINERS.map(inspectAttachmentContainer)
    };
    report.backup = await dumpDatabase(process.env.DATABASE_URL, serverMajor);
    report.restoreDrill = await runRestoreDrill(
      report.backup,
      report.sourceIntegrity,
      serverMajor,
      sourceTables
    );
    report.archiveEvidencePassed =
      report.classification.passed &&
      report.restoreDrill.passed &&
      report.sourceIntegrity.invalidForeignKeyCount === 0;
    if (!report.archiveEvidencePassed) {
      report.blockingReasons.push('备份、表分类或隔离恢复逐表校验未通过。');
    }
    if (!report.freeze.explicitlyEnabledInEffectiveEnv || !report.freeze.configuredFrozenAt) {
      report.blockingReasons.push(
        '有效运行环境尚未显式设置 LEGACY_BUSINESS_READ_ONLY=true 和冻结时间。'
      );
    }
    report.blockingReasons.push('只读归档代码尚未部署并在生产实例验证，V2806 不能标记完成。');
    if (report.runtimeTopology.splitTargetDetected) {
      report.blockingReasons.push(
        '本机运行中的 API 容器数据库目标与有效发布数据库目标不同，部署前必须选择唯一生产数据源。'
      );
    }
    report.v2806Complete = report.archiveEvidencePassed && report.blockingReasons.length === 0;
  } finally {
    await prisma.$disconnect();
  }
}

try {
  await main();
} catch (error) {
  report.error = sanitizeMessage(error instanceof Error ? error.message : error);
  report.blockingReasons.push('V2806 归档执行失败，不能标记完成。');
  report.archiveEvidencePassed = false;
  report.v2806Complete = false;
} finally {
  writeReport();
}

const output = {
  ok: !report.error,
  archiveEvidencePassed: report.archiveEvidencePassed,
  v2806Complete: report.v2806Complete,
  reportPath,
  backupPath: report.backup?.path || null,
  backupSha256: report.backup?.sha256 || null,
  restoreDrillPassed: report.restoreDrill?.passed || false,
  blockingReasons: report.blockingReasons,
  error: report.error
};

if (jsonMode) {
  console.log(JSON.stringify(output, null, 2));
} else {
  console.log(`V2806 report: ${reportPath}`);
  console.log(`Backup: ${report.backup?.path || 'not created'}`);
  console.log(`Restore drill: ${report.restoreDrill?.passed ? 'passed' : 'failed'}`);
  console.log(`V2806 complete: ${report.v2806Complete ? 'yes' : 'no'}`);
  for (const reason of report.blockingReasons) console.log(`- ${reason}`);
  if (report.error) console.error(report.error);
}

process.exitCode = report.error || !report.archiveEvidencePassed ? 1 : 0;
