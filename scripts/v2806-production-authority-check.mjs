#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const jsonMode = process.argv.includes('--json');
const deployEnvPath = resolve(
  rootDir,
  process.env.V2806_DEPLOY_ENV_FILE || '.deploy/local-deploy.env'
);
const archiveReportPath = resolveArchiveReportPath();
const sshTimeoutSeconds = positiveInteger(process.env.V2806_SSH_CONNECT_TIMEOUT_SECONDS, 10);
const redactedRuntimeValues = new Map();

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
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

function argumentValue(prefix) {
  const argument = process.argv.find((item) => item.startsWith(`${prefix}=`));
  return argument ? argument.slice(prefix.length + 1) : null;
}

function resolveArchiveReportPath() {
  const explicit = argumentValue('--archive-report');
  if (explicit) return resolve(rootDir, explicit);
  const outputDir = resolve(rootDir, '.runtime/v2806');
  if (!existsSync(outputDir)) return resolve(outputDir, 'missing-report.json');
  const reports = readdirSync(outputDir)
    .filter((name) => /^v2806-archive-report-.+\.json$/.test(name))
    .map((name) => resolve(outputDir, name))
    .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs);
  return reports[0] || resolve(outputDir, 'missing-report.json');
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function databaseIdentityFromTarget(target) {
  try {
    const url = new URL(target);
    const directMatch = url.hostname.toLowerCase().match(/^db\.([a-z0-9]+)\.supabase\.co$/);
    if (!directMatch) return { provider: 'postgresql', projectRefHash: null };
    return {
      provider: 'supabase',
      projectRefHash: createHash('sha256').update(directMatch[1]).digest('hex')
    };
  } catch {
    return { provider: 'unknown', projectRefHash: null };
  }
}

function databaseIdentitiesMatch(left, right) {
  return Boolean(
    left?.provider === 'supabase' &&
    right?.provider === 'supabase' &&
    left.projectRefHash &&
    left.projectRefHash === right.projectRefHash
  );
}

function catalogFingerprint(catalog) {
  return createHash('sha256').update(JSON.stringify(catalog)).digest('hex');
}

function categoryCatalogFingerprint(catalog, tableNames) {
  const names = new Set(tableNames);
  return catalogFingerprint(catalog.filter((row) => names.has(row.tableName)));
}

function safeIdentifier(value, label) {
  if (!/^[A-Za-z0-9_./:@-]+$/.test(value)) {
    throw new Error(`${label} contains unsupported characters`);
  }
  return value;
}

function sanitizeMessage(value) {
  let message = String(value || '')
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgresql://***:***@')
    .replace(/(password|token|secret|key)=\S+/gi, '$1=[redacted]')
    .trim();
  for (const [secret, replacement] of [...redactedRuntimeValues.entries()].sort(
    (left, right) => right[0].length - left[0].length
  )) {
    if (secret) message = message.replaceAll(secret, replacement);
  }
  return message;
}

function readArchiveReport() {
  if (!existsSync(archiveReportPath)) {
    throw new Error(`V2806 archive report is missing: ${relative(rootDir, archiveReportPath)}`);
  }
  const report = JSON.parse(readFileSync(archiveReportPath, 'utf8'));
  if (!report.archiveEvidencePassed) {
    throw new Error('Latest V2806 archive report did not pass archive evidence checks');
  }
  if (!report.backup?.path || !existsSync(report.backup.path)) {
    throw new Error('V2806 archive backup referenced by the report is missing');
  }
  const actualBackupSha256 = sha256File(report.backup.path);
  if (actualBackupSha256 !== report.backup.sha256) {
    throw new Error('V2806 archive backup SHA-256 does not match the report');
  }
  return {
    report,
    reportPath: relative(rootDir, archiveReportPath),
    actualBackupSha256
  };
}

const remoteProbeSource = String.raw`
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { createRequire } = require('module');

const appDir = process.argv[2];
const pm2AppName = process.argv[3];
const apiPort = Number(process.argv[4]);
const classification = JSON.parse(
  Buffer.from(process.argv[5] || '', 'base64url').toString('utf8')
);
let databaseUrl = '';

function parseEnvFile(filePath) {
  const values = new Map();
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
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

function quoteIdentifier(value) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}

function buildCatalogSql(tables) {
  return tables
    .map(
      (table) => [
        "SELECT '" + table.replaceAll("'", "''") + "'::text AS \"tableName\",",
        'COUNT(*)::text AS "rowCount",',
        "md5(COUNT(*)::text || ':' ||",
        "COALESCE(SUM(hashtextextended(row_to_json(t)::text, 0)::numeric)::text, '0')) AS checksum",
        'FROM public.' + quoteIdentifier(table) + ' AS t'
      ].join(' ')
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

function sanitizeMessage(value) {
  const message = String(value || '');
  return message
    .replaceAll(databaseUrl || '__missing_database_url__', '[database-url-redacted]')
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgresql://***:***@')
    .slice(0, 1200);
}

async function checkLocalHealth() {
  if (!Number.isInteger(apiPort) || apiPort < 1) {
    return { ok: false, status: null, errorCode: 'INVALID_API_PORT' };
  }
  try {
    const response = await fetch('http://127.0.0.1:' + apiPort + '/api/health/ready', {
      signal: AbortSignal.timeout(5000)
    });
    return { ok: response.status === 200, status: response.status };
  } catch (error) {
    return {
      ok: false,
      status: null,
      errorCode: error?.cause?.code || error?.code || 'HEALTH_REQUEST_FAILED'
    };
  }
}

(async () => {
  const envPath = path.join(appDir, '.env');
  if (!fs.existsSync(envPath)) throw new Error('Remote application .env is missing');
  const env = parseEnvFile(envPath);
  databaseUrl = env.get('DATABASE_URL') || '';
  if (!databaseUrl) throw new Error('Remote application DATABASE_URL is missing');
  const url = new URL(databaseUrl);
  process.env.DATABASE_URL = databaseUrl;

  const requireFromApp = createRequire(path.join(appDir, 'package.json'));
  const { PrismaClient } = requireFromApp('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const serverRows = await prisma.$queryRawUnsafe(
      "SELECT current_database() AS \"databaseName\", current_setting('server_version') AS \"serverVersion\""
    );
    const tableRows = await prisma.$queryRawUnsafe(
      "SELECT tablename AS \"tableName\" FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
    );
    const tables = tableRows.map((item) => String(item.tableName));
    const catalog = normalizeCatalog(await prisma.$queryRawUnsafe(buildCatalogSql(tables)));
    const catalogByTable = new Map(catalog.map((row) => [row.tableName, row]));
    const missingClassifiedTables = [
      ...(classification.legacyTables || []),
      ...(classification.sharedTables || []),
      ...(classification.v2Tables || [])
    ].filter((tableName) => !catalogByTable.has(tableName));
    const categoryFingerprint = (tableNames) => {
      const names = new Set(tableNames || []);
      return crypto
        .createHash('sha256')
        .update(JSON.stringify(catalog.filter((row) => names.has(row.tableName))))
        .digest('hex');
    };
    const migrationRows = await prisma.$queryRawUnsafe(
      'SELECT COUNT(*)::text AS count FROM public._prisma_migrations ' +
      'WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'
    );
    const foreignKeyRows = await prisma.$queryRawUnsafe(
      "SELECT COUNT(*)::text AS count, " +
      "COUNT(*) FILTER (WHERE NOT convalidated)::text AS \"invalidCount\" " +
      "FROM pg_constraint con JOIN pg_namespace ns ON ns.oid = con.connamespace " +
      "WHERE con.contype = 'f' AND ns.nspname = 'public'"
    );
    const triggerRows = await prisma.$queryRawUnsafe(
      "SELECT COUNT(*)::text AS count FROM information_schema.triggers " +
      "WHERE trigger_schema = 'public'"
    );

    let pm2 = { found: false, status: null, cwd: null, execPath: null };
    try {
      const apps = JSON.parse(execFileSync('pm2', ['jlist'], { encoding: 'utf8' }) || '[]');
      const app = apps.find((item) => item && item.name === pm2AppName);
      if (app) {
        pm2 = {
          found: true,
          status: app.pm2_env?.status || null,
          cwd: app.pm2_env?.pm_cwd || null,
          execPath: app.pm2_env?.pm_exec_path || null
        };
      }
    } catch {
      pm2 = { found: false, status: null, cwd: null, execPath: null };
    }

    const localHealth = await checkLocalHealth();
    const target =
      'postgresql://' +
      url.hostname +
      ':' +
      (url.port || '5432') +
      '/' +
      url.pathname.replace(/^\//, '');
    const directProjectMatch = url.hostname
      .toLowerCase()
      .match(/^db\.([a-z0-9]+)\.supabase\.co$/);
    const poolerProjectMatch = decodeURIComponent(url.username || '')
      .toLowerCase()
      .match(/\.([a-z0-9]+)$/);
    const supabaseProjectRef = directProjectMatch?.[1] || poolerProjectMatch?.[1] || null;
    const server = serverRows[0] || {};
    const foreignKeys = foreignKeyRows[0] || {};

    process.stdout.write(
      JSON.stringify({
        ok: true,
        mode: 'readonly_remote_production_authority_probe',
        database: {
          target,
          identity: {
            provider:
              url.hostname.toLowerCase().endsWith('.supabase.com') ||
              url.hostname.toLowerCase().endsWith('.supabase.co')
                ? 'supabase'
                : 'postgresql',
            projectRefHash: supabaseProjectRef
              ? crypto.createHash('sha256').update(supabaseProjectRef).digest('hex')
              : null
          },
          name: String(server.databaseName || ''),
          serverVersion: String(server.serverVersion || ''),
          publicTableCount: tables.length,
          legacyTableCount: tables.filter((name) => !name.startsWith('id_business_v2_')).length,
          v2TableCount: tables.filter((name) => name.startsWith('id_business_v2_')).length,
          completedMigrationCount: Number(migrationRows[0]?.count || 0),
          catalogFingerprint: crypto.createHash('sha256').update(JSON.stringify(catalog)).digest('hex'),
          categoryFingerprints: {
            legacy: categoryFingerprint(classification.legacyTables),
            shared: categoryFingerprint(classification.sharedTables),
            v2: categoryFingerprint(classification.v2Tables)
          },
          missingClassifiedTables,
          foreignKeyCount: Number(foreignKeys.count || 0),
          invalidForeignKeyCount: Number(foreignKeys.invalidCount || 0),
          triggerCount: Number(triggerRows[0]?.count || 0)
        },
        runtime: {
          appDir,
          pm2AppName,
          pm2,
          localHealth,
          legacyBusinessReadOnly: env.get('LEGACY_BUSINESS_READ_ONLY') || null,
          legacyBusinessFrozenAt: env.get('LEGACY_BUSINESS_FROZEN_AT') || null
        }
      })
    );
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  process.stdout.write(
    JSON.stringify({
      ok: false,
      mode: 'readonly_remote_production_authority_probe',
      errorCode: error?.code || 'REMOTE_PROBE_FAILED',
      message: sanitizeMessage(error?.message)
    })
  );
  process.exitCode = 1;
});
`;

function runRemoteProbe(deployEnv, classification) {
  const requiredKeys = [
    'SERVER_SSH_HOST',
    'SERVER_SSH_USER',
    'SERVER_APP_DIR',
    'SERVER_API_PORT',
    'SERVER_SSH_KEY'
  ];
  const missingKeys = requiredKeys.filter((key) => !deployEnv.get(key));
  if (missingKeys.length) {
    throw new Error(`Missing deployment settings: ${missingKeys.join(', ')}`);
  }

  const sshHost = safeIdentifier(deployEnv.get('SERVER_SSH_HOST'), 'SERVER_SSH_HOST');
  const sshUser = safeIdentifier(deployEnv.get('SERVER_SSH_USER'), 'SERVER_SSH_USER');
  const appDir = safeIdentifier(deployEnv.get('SERVER_APP_DIR'), 'SERVER_APP_DIR');
  const apiPort = safeIdentifier(deployEnv.get('SERVER_API_PORT'), 'SERVER_API_PORT');
  const pm2AppName = safeIdentifier(
    deployEnv.get('SERVER_PM2_APP') || 'mairuanjian-api',
    'SERVER_PM2_APP'
  );
  const sshKey = resolve(rootDir, deployEnv.get('SERVER_SSH_KEY'));
  if (!existsSync(sshKey)) throw new Error('Configured production SSH key is missing');
  redactedRuntimeValues.set(sshHost, '[ssh-host-redacted]');
  redactedRuntimeValues.set(sshUser, '[ssh-user-redacted]');
  redactedRuntimeValues.set(sshKey, '[ssh-key-redacted]');
  const classificationPayload = Buffer.from(
    JSON.stringify({
      legacyTables: classification.legacyTables,
      sharedTables: classification.sharedTables,
      v2Tables: classification.v2Tables
    })
  ).toString('base64url');

  const result = spawnSync(
    'ssh',
    [
      '-i',
      sshKey,
      '-o',
      'IdentitiesOnly=yes',
      '-o',
      'StrictHostKeyChecking=accept-new',
      '-o',
      `ConnectTimeout=${sshTimeoutSeconds}`,
      `${sshUser}@${sshHost}`,
      'node',
      '-',
      appDir,
      pm2AppName,
      apiPort,
      classificationPayload
    ],
    {
      cwd: rootDir,
      encoding: 'utf8',
      input: remoteProbeSource,
      maxBuffer: 20 * 1024 * 1024,
      timeout: (sshTimeoutSeconds + 120) * 1000,
      stdio: ['pipe', 'pipe', 'pipe']
    }
  );

  const stdout = String(result.stdout || '').trim();
  if (!stdout) {
    throw new Error(
      `Production SSH probe returned no JSON: ${sanitizeMessage(result.stderr) || 'no details'}`
    );
  }

  let remote;
  try {
    remote = JSON.parse(stdout);
  } catch {
    throw new Error('Production SSH probe returned invalid JSON');
  }
  if (result.status !== 0 || !remote.ok) {
    throw new Error(
      `Production SSH probe failed: ${sanitizeMessage(remote.message || result.stderr)}`
    );
  }
  return { remote, expectedAppDir: appDir };
}

function majorVersion(value) {
  return String(value || '').split('.')[0];
}

function compareAuthority(archive, remoteResult) {
  const { report, reportPath, actualBackupSha256 } = archive;
  const { remote, expectedAppDir } = remoteResult;
  const archiveDatabaseIdentity = databaseIdentityFromTarget(report.source.databaseTarget);
  const exactDatabaseTargetMatch = remote.database.target === report.source.databaseTarget;
  const databaseIdentityMatch = databaseIdentitiesMatch(
    archiveDatabaseIdentity,
    remote.database.identity
  );
  const archiveCategoryFingerprints = {
    legacy: categoryCatalogFingerprint(
      report.sourceIntegrity.catalog,
      report.classification.legacyTables
    ),
    shared: categoryCatalogFingerprint(
      report.sourceIntegrity.catalog,
      report.classification.sharedTables
    ),
    v2: categoryCatalogFingerprint(report.sourceIntegrity.catalog, report.classification.v2Tables)
  };
  const checks = [
    {
      key: 'archive_backup_sha256',
      passed: actualBackupSha256 === report.backup.sha256
    },
    {
      key: 'database_target',
      passed: exactDatabaseTargetMatch || databaseIdentityMatch,
      matchMode: exactDatabaseTargetMatch
        ? 'exact_endpoint'
        : databaseIdentityMatch
          ? 'verified_supabase_project_alias'
          : 'mismatch'
    },
    {
      key: 'database_name',
      passed: remote.database.name === report.source.databaseName
    },
    {
      key: 'database_major_version',
      passed:
        majorVersion(remote.database.serverVersion) === majorVersion(report.source.serverVersion)
    },
    {
      key: 'public_table_count',
      passed: remote.database.publicTableCount === report.classification.publicTableCount
    },
    {
      key: 'v2_table_count',
      passed: remote.database.v2TableCount === report.classification.v2TableCount
    },
    {
      key: 'catalog_fingerprint',
      passed: remote.database.catalogFingerprint === report.sourceIntegrity.catalogFingerprint,
      required: false
    },
    {
      key: 'legacy_catalog_fingerprint',
      passed: remote.database.categoryFingerprints?.legacy === archiveCategoryFingerprints.legacy
    },
    {
      key: 'shared_catalog_fingerprint',
      passed: remote.database.categoryFingerprints?.shared === archiveCategoryFingerprints.shared,
      required: false
    },
    {
      key: 'v2_catalog_fingerprint',
      passed: remote.database.categoryFingerprints?.v2 === archiveCategoryFingerprints.v2,
      required: false
    },
    {
      key: 'classified_table_coverage',
      passed: remote.database.missingClassifiedTables?.length === 0
    },
    {
      key: 'foreign_keys',
      passed:
        remote.database.foreignKeyCount === report.sourceIntegrity.foreignKeyCount &&
        remote.database.invalidForeignKeyCount === 0
    },
    {
      key: 'triggers',
      passed: remote.database.triggerCount === report.sourceIntegrity.triggerCount
    },
    {
      key: 'pm2_runtime',
      passed:
        remote.runtime.pm2.found &&
        remote.runtime.pm2.status === 'online' &&
        [expectedAppDir, `${expectedAppDir}/apps/api`].includes(remote.runtime.pm2.cwd) &&
        remote.runtime.pm2.execPath === `${expectedAppDir}/apps/api/dist/main.js`
    },
    {
      key: 'remote_local_health',
      passed: remote.runtime.localHealth.ok && remote.runtime.localHealth.status === 200
    }
  ];
  const failedChecks = checks
    .filter((check) => check.required !== false && !check.passed)
    .map((check) => check.key);
  const observedDrift = checks
    .filter((check) => check.required === false && !check.passed)
    .map((check) => check.key);
  const authorityConfirmed = failedChecks.length === 0;
  const frozenAt = remote.runtime.legacyBusinessFrozenAt;
  const freezeConfigPresent =
    remote.runtime.legacyBusinessReadOnly === 'true' &&
    Boolean(frozenAt) &&
    !Number.isNaN(new Date(frozenAt).getTime());

  return {
    ok: authorityConfirmed,
    mode: 'readonly_v2806_production_authority_check',
    checkedAt: new Date().toISOString(),
    archive: {
      reportPath,
      databaseTarget: report.source.databaseTarget,
      databaseIdentity: archiveDatabaseIdentity,
      catalogFingerprint: report.sourceIntegrity.catalogFingerprint,
      categoryFingerprints: archiveCategoryFingerprints,
      publicTableCount: report.classification.publicTableCount,
      backupSha256: report.backup.sha256
    },
    production: remote,
    checks,
    failedChecks,
    observedDrift,
    authorityConfirmed,
    freezeConfigPresent,
    v2806Complete: false,
    nextAction: authorityConfirmed
      ? freezeConfigPresent
        ? 'Run authenticated production HTTP freeze verification before closing V2806.'
        : 'Deploy V2806 code and explicitly set the production freeze timestamp.'
      : 'Do not deploy or switch databases until every authority check passes.'
  };
}

function printResult(result) {
  if (jsonMode) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log('V2806 production authority check');
  console.log('================================');
  console.log(`Authority confirmed: ${result.authorityConfirmed ? 'yes' : 'no'}`);
  console.log(`Freeze config present: ${result.freezeConfigPresent ? 'yes' : 'no'}`);
  console.log(`Archive report: ${result.archive.reportPath}`);
  console.log(`Database target: ${result.production.database.target}`);
  console.log(`Public tables: ${result.production.database.publicTableCount}`);
  console.log(`Catalog fingerprint: ${result.production.database.catalogFingerprint}`);
  for (const check of result.checks) {
    const status = check.passed ? 'PASS' : check.required === false ? 'DRIFT' : 'FAIL';
    console.log(`${status} ${check.key}`);
  }
  console.log(`Next: ${result.nextAction}`);
}

function runSelfTest() {
  const appDir = '/srv/example';
  const fingerprint = 'a'.repeat(64);
  const legacyFingerprint = 'd'.repeat(64);
  const sharedFingerprint = 'e'.repeat(64);
  const v2Fingerprint = 'f'.repeat(64);
  const catalog = [
    { tableName: 'legacy_record', rowCount: '1', checksum: 'legacy' },
    { tableName: 'shared_record', rowCount: '1', checksum: 'shared' },
    { tableName: 'id_business_v2_record', rowCount: '1', checksum: 'v2' }
  ];
  const report = {
    backup: { sha256: 'b'.repeat(64) },
    source: {
      databaseTarget: 'postgresql://db.syntheticproject.supabase.co:5432/app',
      databaseName: 'app',
      serverVersion: '17.6'
    },
    classification: {
      publicTableCount: 88,
      v2TableCount: 16,
      legacyTables: ['legacy_record'],
      sharedTables: ['shared_record'],
      v2Tables: ['id_business_v2_record']
    },
    sourceIntegrity: {
      catalogFingerprint: fingerprint,
      catalog,
      foreignKeyCount: 198,
      triggerCount: 25
    }
  };
  const remote = {
    ok: true,
    database: {
      target: 'postgresql://pooler.supabase.com:5432/app',
      identity: {
        provider: 'supabase',
        projectRefHash: createHash('sha256').update('syntheticproject').digest('hex')
      },
      name: report.source.databaseName,
      serverVersion: report.source.serverVersion,
      publicTableCount: 88,
      v2TableCount: 16,
      catalogFingerprint: fingerprint,
      categoryFingerprints: {
        legacy: categoryCatalogFingerprint(catalog, ['legacy_record']),
        shared: categoryCatalogFingerprint(catalog, ['shared_record']),
        v2: categoryCatalogFingerprint(catalog, ['id_business_v2_record'])
      },
      missingClassifiedTables: [],
      foreignKeyCount: 198,
      invalidForeignKeyCount: 0,
      triggerCount: 25
    },
    runtime: {
      pm2: {
        found: true,
        status: 'online',
        cwd: `${appDir}/apps/api`,
        execPath: `${appDir}/apps/api/dist/main.js`
      },
      localHealth: { ok: true, status: 200 },
      legacyBusinessReadOnly: 'true',
      legacyBusinessFrozenAt: '2026-07-26T00:00:00.000Z'
    }
  };
  const archive = {
    report,
    reportPath: '.runtime/v2806/self-test.json',
    actualBackupSha256: report.backup.sha256
  };
  const passResult = compareAuthority(archive, { remote, expectedAppDir: appDir });
  const runtimeDriftRemote = structuredClone(remote);
  runtimeDriftRemote.database.catalogFingerprint = sharedFingerprint;
  runtimeDriftRemote.database.categoryFingerprints.shared = sharedFingerprint;
  runtimeDriftRemote.database.categoryFingerprints.v2 = v2Fingerprint;
  const runtimeDriftResult = compareAuthority(archive, {
    remote: runtimeDriftRemote,
    expectedAppDir: appDir
  });
  const mismatchRemote = structuredClone(remote);
  mismatchRemote.database.categoryFingerprints.legacy = legacyFingerprint;
  const mismatchResult = compareAuthority(archive, {
    remote: mismatchRemote,
    expectedAppDir: appDir
  });
  if (
    !passResult.authorityConfirmed ||
    passResult.checks.find((check) => check.key === 'database_target')?.matchMode !==
      'verified_supabase_project_alias' ||
    !runtimeDriftResult.authorityConfirmed ||
    !runtimeDriftResult.observedDrift.includes('shared_catalog_fingerprint') ||
    !runtimeDriftResult.observedDrift.includes('v2_catalog_fingerprint') ||
    mismatchResult.authorityConfirmed ||
    !mismatchResult.failedChecks.includes('legacy_catalog_fingerprint')
  ) {
    throw new Error('V2806 authority comparison self-test failed');
  }
  console.log(
    JSON.stringify(
      {
        ok: true,
        mode: 'v2806_authority_comparison_self_test',
        matchingSnapshotAccepted: true,
        verifiedSupabaseEndpointAliasAccepted: true,
        sharedAndV2RuntimeDriftAccepted: true,
        legacyCatalogMismatchRejected: true
      },
      null,
      2
    )
  );
}

if (process.argv.includes('--self-test')) {
  runSelfTest();
} else {
  try {
    const archive = readArchiveReport();
    const deployEnv = parseEnvFile(deployEnvPath);
    const remote = runRemoteProbe(deployEnv, archive.report.classification);
    const result = compareAuthority(archive, remote);
    printResult(result);
    process.exitCode = result.ok ? 0 : 1;
  } catch (error) {
    const failure = {
      ok: false,
      mode: 'readonly_v2806_production_authority_check',
      checkedAt: new Date().toISOString(),
      authorityConfirmed: false,
      freezeConfigPresent: false,
      v2806Complete: false,
      errorCode: error?.code || 'AUTHORITY_CHECK_FAILED',
      message: sanitizeMessage(error?.message),
      nextAction:
        'Restore read-only SSH access to the production PM2 host and rerun this check. Do not deploy or switch databases.'
    };
    if (jsonMode) console.log(JSON.stringify(failure, null, 2));
    else {
      console.error('V2806 production authority check failed.');
      console.error(failure.message);
      console.error(`Next: ${failure.nextAction}`);
    }
    process.exitCode = 1;
  }
}
