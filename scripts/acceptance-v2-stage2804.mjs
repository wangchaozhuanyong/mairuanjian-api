#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash, randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { assertLocalAcceptanceDatabase } from './lib/development-data-cleanup.mjs';

const scrypt = promisify(scryptCallback);
const DEFAULT_API_BASE_URL = 'http://localhost:3000/api';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function loadEnvFile(filePath) {
  try {
    for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const separator = trimmed.indexOf('=');
      if (separator < 0) continue;
      process.env[trimmed.slice(0, separator)] ??= trimmed.slice(separator + 1);
    }
  } catch {
    // Required values are reported by the assertions below.
  }
}

function trimTrailingSlash(value) {
  return String(value).replace(/\/$/, '');
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${derivedKey.toString('hex')}`;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function serialize(value) {
  return JSON.stringify(value);
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function main() {
  loadEnvFile('.env');
  loadEnvFile('apps/api/.env');

  const apiBaseUrl = trimTrailingSlash(
    process.env.V2_STAGE2804_ACCEPTANCE_API_BASE_URL ?? DEFAULT_API_BASE_URL
  );
  const adminBaseUrl = process.env.V2_STAGE2804_ACCEPTANCE_ADMIN_BASE_URL
    ? trimTrailingSlash(process.env.V2_STAGE2804_ACCEPTANCE_ADMIN_BASE_URL)
    : null;
  const databaseUrl = process.env.DATABASE_URL;
  const applicationLogPath = process.env.V2_STAGE2804_ACCEPTANCE_API_LOG_PATH;
  const keepData = process.env.V2_STAGE2804_ACCEPTANCE_KEEP_DATA === '1';

  assert.ok(databaseUrl, '缺少 V2804 验收 DATABASE_URL');
  assert.ok(applicationLogPath, '缺少 V2804 隔离 API 日志路径');
  assertLocalAcceptanceDatabase(apiBaseUrl, databaseUrl);
  assert.equal(
    new URL(databaseUrl).pathname.toLowerCase(),
    '/v2804_acceptance',
    'V2804 只能在名称为 v2804_acceptance 的一次性数据库运行'
  );
  if (adminBaseUrl) {
    assert.ok(
      ['localhost', '127.0.0.1', '::1'].includes(new URL(adminBaseUrl).hostname),
      'V2804 页面验收只允许本地 Admin 地址'
    );
  }

  const prisma = new PrismaClient();
  const suffix = `${Date.now()}`.slice(-10);
  const startedAt = new Date();
  const optionIds = [];
  const customerIds = [];
  const accountIds = [];
  const giftCardIds = [];
  const orderIds = [];
  const activationIds = [];
  const renewalOperationIds = [];
  const approvalIds = [];
  const userIds = [];
  const temporaryRoleIds = [];
  const exchangeRunIds = [];
  const objectIds = new Set();
  const responseBodiesToScan = [];
  let primaryError = null;
  let summary = null;

  async function createTemporaryRole(code, name, permissionCodes) {
    const permissions = await prisma.permission.findMany({
      where: { code: { in: permissionCodes } },
      select: { id: true, code: true }
    });
    assert.deepEqual(
      new Set(permissions.map((permission) => permission.code)),
      new Set(permissionCodes),
      `${name}缺少预期权限定义`
    );
    const role = await prisma.role.create({
      data: {
        code,
        name,
        description: 'V2804 一次性最小权限验收角色',
        rolePermissions: {
          create: permissions.map((permission) => ({
            permissionId: permission.id
          }))
        }
      }
    });
    temporaryRoleIds.push(role.id);
    return role;
  }

  async function createTemporaryUser(label, role) {
    const password = randomBytes(24).toString('base64url');
    const user = await prisma.user.create({
      data: {
        username: `v2804_${label}_${suffix}`,
        passwordHash: await hashPassword(password),
        displayName: `V2804 ${label}`,
        status: 'active',
        userRoles: {
          create: {
            roleId: role.id
          }
        }
      }
    });
    userIds.push(user.id);
    return {
      id: user.id,
      username: user.username,
      password,
      roleCode: role.code
    };
  }

  async function rawRequest(path, options = {}) {
    const { token, controlledSecretResponse = false, ...fetchOptions } = options;
    const isFormData = fetchOptions.body instanceof FormData;
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...fetchOptions,
      headers: {
        ...(!isFormData ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(fetchOptions.headers ?? {})
      }
    });
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // The status assertion reports invalid JSON without echoing the full body.
    }
    if (!controlledSecretResponse) {
      responseBodiesToScan.push({ path, status: response.status, text });
    }
    return { response, json, text };
  }

  async function expectStatus(token, method, path, expectedStatus, body) {
    const result = await rawRequest(path, {
      token,
      method,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    assert.equal(
      result.response.status,
      expectedStatus,
      `${method} ${path} 应返回 ${expectedStatus}，实际 ${result.response.status}`
    );
    return result;
  }

  async function api(token, method, path, body, options = {}) {
    const result = await rawRequest(path, {
      token,
      method,
      controlledSecretResponse: options.controlledSecretResponse,
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body)
    });
    assert.ok(result.response.ok, `${method} ${path} 请求失败：${result.response.status}`);
    assert.equal(result.json?.success, true, `${method} ${path} 未返回统一成功结构`);
    return {
      data: result.json.data,
      headers: result.response.headers
    };
  }

  async function login(credentials) {
    const result = await api(null, 'POST', '/auth/login', {
      username: credentials.username,
      password: credentials.password
    });
    assert.ok(result.data.accessToken, `${credentials.roleCode} 登录缺少 accessToken`);
    return result.data.accessToken;
  }

  async function createOption(token, type, name, parentId = null, extra = {}) {
    const result = await api(token, 'POST', '/id-business-v2/options', {
      type,
      name,
      parentId,
      remark: `V2804 security QA ${suffix}`,
      ...extra
    });
    optionIds.push(result.data.id);
    objectIds.add(result.data.id);
    return result.data;
  }

  async function creditGiftCard(token, accountId, supplierOptionId, code, marker, faceValue) {
    const form = new FormData();
    form.set('code', code);
    form.set('faceValue', faceValue);
    form.set('exchangeRate', '3');
    form.set('supplierOptionId', supplierOptionId);
    form.set('idempotencyKey', `v2804-credit-${marker}-${suffix}`);
    form.set('remark', `V2804 ${marker} encrypted gift card`);
    const result = await api(
      token,
      'POST',
      `/id-business-v2/gift-cards/${accountId}/credits`,
      form
    );
    giftCardIds.push(result.data.giftCard.id);
    objectIds.add(result.data.giftCard.id);
    objectIds.add(result.data.ledgerEntry.id);
    return result.data;
  }

  async function createOrder(token, input) {
    const result = await api(token, 'POST', '/id-business-v2/orders', input);
    orderIds.push(result.data.order.id);
    objectIds.add(result.data.order.id);
    if (result.data.lock?.id) objectIds.add(result.data.lock.id);
    return result.data;
  }

  async function createApprovedAccess({
    requesterId,
    approverId,
    module,
    fieldName,
    objectType,
    objectId,
    reason
  }) {
    const approval = await prisma.sensitiveAccessApproval.create({
      data: {
        requesterId,
        approverId,
        module,
        fieldName,
        objectType,
        objectId,
        reason,
        status: 'approved',
        decisionNote: 'V2804 isolated approved access',
        approvedAt: new Date(),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000)
      }
    });
    approvalIds.push(approval.id);
    return approval;
  }

  async function revealAndVerify({
    token,
    requesterId,
    approverId,
    path,
    field,
    resultKey,
    plaintext,
    module,
    fieldName,
    objectType,
    objectId,
    auditAction
  }) {
    const reason = `V2804 受控查看 ${fieldName}`;
    const approval = await createApprovedAccess({
      requesterId,
      approverId,
      module,
      fieldName,
      objectType,
      objectId,
      reason
    });
    const body = {
      ...(field ? { field } : {}),
      reason,
      approvalId: approval.id
    };
    const before = new Date();
    const result = await api(token, 'POST', path, body, {
      controlledSecretResponse: true
    });
    assert.equal(result.data[resultKey], plaintext, `${fieldName}受控解密值不一致`);
    assert.match(result.headers.get('cache-control') ?? '', /no-store/i);
    assert.match(result.headers.get('pragma') ?? '', /no-cache/i);

    const [accessLog, auditLog] = await Promise.all([
      prisma.sensitiveAccessLog.findFirst({
        where: {
          userId: requesterId,
          module,
          fieldName,
          objectType,
          objectId,
          createdAt: { gte: before }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.auditLog.findFirst({
        where: {
          userId: requesterId,
          action: auditAction,
          objectType,
          objectId,
          createdAt: { gte: before }
        },
        orderBy: { createdAt: 'desc' }
      })
    ]);
    assert.ok(accessLog, `${fieldName}缺少敏感访问日志`);
    assert.equal(accessLog.approved, true, `${fieldName}审批结果未记录为已核验`);
    assert.equal(accessLog.accessReason, reason, `${fieldName}查看原因未写入`);
    assert.ok(auditLog, `${fieldName}缺少操作审计`);
    assert.equal(serialize(auditLog).includes(plaintext), false, `${fieldName}明文泄露到审计`);
  }

  async function runUiChecks(credentials, records) {
    if (!adminBaseUrl) {
      return {
        executed: false,
        reason: 'V2_STAGE2804_ACCEPTANCE_ADMIN_BASE_URL not configured'
      };
    }

    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ headless: true });
    const browserErrors = [];
    const failedResponses = [];
    const screenshots = [];
    mkdirSync('qa-artifacts', { recursive: true });

    async function openRolePage(roleCredentials, route) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      page.on('pageerror', (error) => browserErrors.push(`pageerror:${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') browserErrors.push(`console:${message.text()}`);
      });
      page.on('response', (response) => {
        if (response.status() < 400) return;
        failedResponses.push(
          `${response.status()}:${response.request().method()}:${new URL(response.url()).pathname}`
        );
      });
      await page.goto(`${adminBaseUrl}/login?redirect=${encodeURIComponent(route)}`);
      await page.locator('[name="username"]').fill(roleCredentials.username);
      await page.locator('[name="password"]').fill(roleCredentials.password);
      await page.getByRole('button', { name: '登录', exact: true }).click();
      await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });
      return { context, page };
    }

    try {
      const finance = await openRolePage(credentials.finance, '/v2/accounts');
      await finance.page.getByText(records.accountMasked, { exact: true }).first().waitFor();
      for (const title of ['查看完整ID账号', '查看ID密码', '查看手机号码', '查看密保资料']) {
        assert.equal(
          await finance.page.locator(`button[title="${title}"]`).count(),
          0,
          `财务账号不应显示${title}`
        );
      }
      assert.equal(
        await finance.page.getByRole('button', { name: '新增 ID', exact: true }).count(),
        0,
        '财务账号不应显示新增 ID'
      );
      const financeBody = await finance.page.locator('body').innerText();
      for (const secret of records.secrets) {
        assert.equal(financeBody.includes(secret), false, '财务页面泄露敏感明文');
      }
      const financeShot = 'qa-artifacts/v2804-finance-accounts-permissions.png';
      await finance.page.screenshot({ path: financeShot, fullPage: true });
      screenshots.push(financeShot);
      await finance.context.close();

      const minimum = await openRolePage(credentials.minimum, '/v2/customers');
      await minimum.page.getByText(records.customerName, { exact: true }).first().waitFor();
      assert.equal(
        await minimum.page.locator('button[title="查看完整手机号"]').count(),
        0,
        '最小权限账号不应显示完整手机号按钮'
      );
      assert.equal(
        await minimum.page.getByRole('button', { name: '新增客户', exact: true }).count(),
        0,
        '最小权限账号不应显示新增客户'
      );
      const minimumShot = 'qa-artifacts/v2804-minimum-customers-permissions.png';
      await minimum.page.screenshot({ path: minimumShot, fullPage: true });
      screenshots.push(minimumShot);
      await minimum.context.close();

      const admin = await openRolePage(credentials.admin, '/v2/accounts');
      await admin.page.getByText(records.accountMasked, { exact: true }).first().waitFor();
      assert.ok(
        (await admin.page.locator('button[title="查看ID密码"]').count()) > 0,
        '管理员页面缺少受控密码查看按钮'
      );
      assert.ok(
        (await admin.page.getByRole('button', { name: '新增 ID', exact: true }).count()) > 0,
        '管理员页面缺少新增 ID'
      );
      const adminShot = 'qa-artifacts/v2804-admin-accounts-permissions.png';
      await admin.page.screenshot({ path: adminShot, fullPage: true });
      screenshots.push(adminShot);
      await admin.context.close();

      const operation = await openRolePage(credentials.operation, '/v2/options');
      await operation.page.getByText('选项设置', { exact: true }).first().waitFor();
      const operationShot = 'qa-artifacts/v2804-operation-options-permissions.png';
      await operation.page.screenshot({ path: operationShot, fullPage: true });
      screenshots.push(operationShot);
      await operation.context.close();

      const technician = await openRolePage(credentials.technician, '/v2/accounts');
      await technician.page.waitForURL((url) => url.pathname === '/403', { timeout: 10_000 });
      const technicianShot = 'qa-artifacts/v2804-technician-route-forbidden.png';
      await technician.page.screenshot({ path: technicianShot, fullPage: true });
      screenshots.push(technicianShot);
      await technician.context.close();
    } finally {
      await browser.close();
    }

    assert.deepEqual(
      browserErrors,
      [],
      `V2804 页面出现浏览器错误：${browserErrors.join('; ')}；失败请求：${failedResponses.join('; ')}`
    );
    return {
      executed: true,
      roleButtonVisibilityPassed: true,
      browserErrorCount: 0,
      screenshots
    };
  }

  async function cleanup() {
    const knownObjectIds = [...objectIds].filter((id) => UUID_PATTERN.test(id));

    const createdRuns = await prisma.idBusinessV2ExchangeRateRun.findMany({
      where: { triggeredByUserId: { in: userIds } },
      select: { id: true }
    });
    exchangeRunIds.push(...createdRuns.map((run) => run.id));
    const uniqueExchangeRunIds = [...new Set(exchangeRunIds)];
    if (uniqueExchangeRunIds.length) {
      await prisma.$transaction(async (tx) => {
        const triggerTables = [
          'id_business_v2_exchange_rate_quote_samples',
          'id_business_v2_exchange_rate_provider_snapshots',
          'id_business_v2_exchange_rate_snapshots',
          'id_business_v2_exchange_rate_runs'
        ];
        for (const table of triggerTables) {
          await tx.$executeRawUnsafe(`ALTER TABLE "${table}" DISABLE TRIGGER USER`);
        }

        const snapshots = await tx.idBusinessV2ExchangeRateSnapshot.findMany({
          where: { runId: { in: uniqueExchangeRunIds } },
          select: { id: true }
        });
        const snapshotIds = snapshots.map((snapshot) => snapshot.id);
        if (snapshotIds.length) {
          const providers = await tx.idBusinessV2ExchangeRateProviderSnapshot.findMany({
            where: { snapshotId: { in: snapshotIds } },
            select: { id: true }
          });
          const providerIds = providers.map((provider) => provider.id);
          if (providerIds.length) {
            await tx.idBusinessV2ExchangeRateQuoteSample.deleteMany({
              where: { providerSnapshotId: { in: providerIds } }
            });
          }
          await tx.idBusinessV2ExchangeRateProviderSnapshot.deleteMany({
            where: { snapshotId: { in: snapshotIds } }
          });
          await tx.idBusinessV2ExchangeRateSnapshot.deleteMany({
            where: { id: { in: snapshotIds } }
          });
        }
        await tx.idBusinessV2ExchangeRateRun.deleteMany({
          where: { id: { in: uniqueExchangeRunIds } }
        });

        for (const table of [...triggerTables].reverse()) {
          await tx.$executeRawUnsafe(`ALTER TABLE "${table}" ENABLE TRIGGER USER`);
        }
      });
    }

    if (approvalIds.length) {
      await prisma.sensitiveAccessApproval.deleteMany({ where: { id: { in: approvalIds } } });
    }
    if (knownObjectIds.length || userIds.length) {
      await prisma.sensitiveAccessLog.deleteMany({
        where: {
          OR: [
            ...(knownObjectIds.length ? [{ objectId: { in: knownObjectIds } }] : []),
            ...(userIds.length ? [{ userId: { in: userIds } }] : [])
          ]
        }
      });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            ...(knownObjectIds.length ? [{ objectId: { in: knownObjectIds } }] : []),
            ...(userIds.length ? [{ userId: { in: userIds } }] : [])
          ]
        }
      });
    }
    if (renewalOperationIds.length) {
      await prisma.idBusinessV2RenewalEvidence.deleteMany({
        where: { operationId: { in: renewalOperationIds } }
      });
      await prisma.idBusinessV2RenewalOperation.deleteMany({
        where: { id: { in: renewalOperationIds } }
      });
    }
    if (activationIds.length) {
      await prisma.idBusinessV2Activation.deleteMany({ where: { id: { in: activationIds } } });
    }
    if (orderIds.length) {
      await prisma.idBusinessV2AccountLock.deleteMany({ where: { orderId: { in: orderIds } } });
    }
    if (accountIds.length || giftCardIds.length || orderIds.length) {
      await prisma.idBusinessV2BalanceLedger.deleteMany({
        where: {
          OR: [
            ...(accountIds.length ? [{ accountId: { in: accountIds } }] : []),
            ...(giftCardIds.length ? [{ giftCardId: { in: giftCardIds } }] : []),
            ...(orderIds.length ? [{ orderId: { in: orderIds } }] : [])
          ]
        }
      });
    }
    if (orderIds.length) {
      await prisma.idBusinessV2Order.deleteMany({ where: { id: { in: orderIds } } });
    }
    if (giftCardIds.length) {
      await prisma.idBusinessV2GiftCard.deleteMany({ where: { id: { in: giftCardIds } } });
    }
    if (accountIds.length) {
      await prisma.idBusinessV2Account.deleteMany({ where: { id: { in: accountIds } } });
    }
    if (customerIds.length) {
      await prisma.idBusinessV2CustomerService.deleteMany({
        where: { customerId: { in: customerIds } }
      });
      await prisma.idBusinessV2CustomerTag.deleteMany({
        where: { customerId: { in: customerIds } }
      });
      await prisma.idBusinessV2Customer.deleteMany({ where: { id: { in: customerIds } } });
    }
    for (const optionId of [...optionIds].reverse()) {
      await prisma.idBusinessV2Option.deleteMany({ where: { id: optionId } });
    }
    if (userIds.length) {
      await prisma.activeSession.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.loginLog.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (temporaryRoleIds.length) {
      await prisma.rolePermission.deleteMany({ where: { roleId: { in: temporaryRoleIds } } });
      await prisma.role.deleteMany({ where: { id: { in: temporaryRoleIds } } });
    }
  }

  try {
    await prisma.$connect();
    const health = await rawRequest('/health/ready');
    assert.equal(health.response.status, 200, 'V2804 API readiness 失败');

    const roleEntries = await prisma.role.findMany({
      where: { code: { in: ['admin', 'operation', 'finance', 'technician'] } }
    });
    const roles = Object.fromEntries(roleEntries.map((role) => [role.code, role]));
    for (const roleCode of ['admin', 'operation', 'finance', 'technician']) {
      assert.ok(roles[roleCode], `缺少 ${roleCode} 固定角色`);
    }

    const minimumRole = await createTemporaryRole(`v2804_minimum_${suffix}`, 'V2804 最小权限', [
      'customer.view',
      'apple.account.view'
    ]);
    const sensitiveRole = await createTemporaryRole(
      `v2804_sensitive_${suffix}`,
      'V2804 受控敏感查看',
      [
        'customer.view',
        'customer.view_phone',
        'apple.account.view',
        'apple.account.view_full',
        'apple.secret.view_password',
        'apple.secret.view_phone',
        'apple.secret.view_security'
      ]
    );

    const credentials = {
      admin: await createTemporaryUser('admin', roles.admin),
      operation: await createTemporaryUser('operation', roles.operation),
      finance: await createTemporaryUser('finance', roles.finance),
      technician: await createTemporaryUser('technician', roles.technician),
      minimum: await createTemporaryUser('minimum', minimumRole),
      sensitive: await createTemporaryUser('sensitive', sensitiveRole)
    };
    const tokens = {};
    for (const [key, value] of Object.entries(credentials)) {
      tokens[key] = await login(value);
    }

    for (const path of [
      '/id-business-v2/accounts',
      '/id-business-v2/customers',
      '/id-business-v2/orders',
      '/id-business-v2/options/selectors?type=id_status',
      '/id-business-v2/accounts/11111111-1111-4111-8111-111111111111/reveal-secret'
    ]) {
      const result = await rawRequest(path, {
        method: path.includes('reveal-secret') ? 'POST' : 'GET',
        body: path.includes('reveal-secret')
          ? JSON.stringify({ field: 'password', reason: 'V2804 unauthorized' })
          : undefined
      });
      assert.equal(result.response.status, 401, `未登录 ${path} 应返回 401`);
    }

    await expectStatus(
      tokens.finance,
      'GET',
      '/id-business-v2/options/selectors?type=id_status',
      200
    );
    await expectStatus(tokens.finance, 'GET', '/id-business-v2/options', 403);
    await expectStatus(tokens.finance, 'GET', '/id-business-v2/accounts', 200);
    await expectStatus(tokens.finance, 'GET', '/id-business-v2/customers', 200);
    await expectStatus(tokens.finance, 'GET', '/id-business-v2/orders', 200);
    await expectStatus(tokens.finance, 'GET', '/id-business-v2/gift-cards/records', 200);
    await expectStatus(tokens.operation, 'GET', '/id-business-v2/options', 200);
    await expectStatus(tokens.operation, 'GET', '/id-business-v2/exchange-rates/overview', 200);
    await expectStatus(tokens.operation, 'GET', '/id-business-v2/accounts', 403);
    await expectStatus(tokens.technician, 'GET', '/id-business-v2/exchange-rates/overview', 200);
    await expectStatus(tokens.technician, 'GET', '/id-business-v2/accounts', 403);
    await expectStatus(
      tokens.minimum,
      'GET',
      '/id-business-v2/options/selectors?type=country',
      200
    );
    await expectStatus(tokens.minimum, 'GET', '/id-business-v2/accounts', 200);
    await expectStatus(tokens.minimum, 'GET', '/id-business-v2/customers', 200);
    await expectStatus(tokens.minimum, 'GET', '/id-business-v2/orders', 403);
    await expectStatus(tokens.minimum, 'POST', '/id-business-v2/accounts', 403, {
      appleId: 'must-not-be-created@example.com'
    });

    const statusSelectors = await api(
      tokens.admin,
      'GET',
      '/id-business-v2/options/selectors?type=id_status'
    );
    const normalStatus = statusSelectors.data.items.find((item) => item.code === 'normal');
    assert.ok(normalStatus, '缺少系统固定 normal 状态');

    const locationName = `V2804 美国 ${suffix}`;
    const country = await createOption(tokens.admin, 'country', locationName);
    const category = await createOption(
      tokens.admin,
      'business_category',
      `V2804 分类 ${suffix}`,
      country.id
    );
    const service = await createOption(
      tokens.admin,
      'service',
      `V2804 服务 ${suffix}`,
      category.id
    );
    const source = await createOption(tokens.admin, 'customer_source', `V2804 来源 ${suffix}`);
    const idSupplier = await createOption(tokens.admin, 'id_supplier', `V2804 ID供应商 ${suffix}`);
    const topupSupplier = await createOption(
      tokens.admin,
      'topup_supplier',
      `V2804 加卡供应商 ${suffix}`
    );
    const settlementPlatform = await createOption(
      tokens.admin,
      'settlement_platform',
      `V2804 结算平台 ${suffix}`,
      null,
      { fixedFee: '1', percentageFee: '2' }
    );

    const customerPhone = `155${suffix.slice(-8)}`;
    const customerName = `V2804 客户 ${suffix}`;
    const customer = await api(tokens.admin, 'POST', '/id-business-v2/customers', {
      name: customerName,
      phone: customerPhone,
      sourceOptionId: source.id,
      serviceOptionIds: [service.id],
      sortOrder: 2804,
      remark: 'V2804 encrypted customer'
    });
    customerIds.push(customer.data.id);
    objectIds.add(customer.data.id);

    const appleId = `v2804.${suffix}@example.com`;
    const applePassword = `V2804-${suffix}-Password!`;
    const accountPhone = `166${suffix.slice(-8)}`;
    const securityInfo = `V2804-security-${suffix}`;
    const account = await api(tokens.admin, 'POST', '/id-business-v2/accounts', {
      appleId,
      password: applePassword,
      phone: accountPhone,
      securityInfo,
      countryOptionId: country.id,
      statusOptionId: normalStatus.id,
      supplierOptionId: idSupplier.id,
      purchaseCost: '25',
      sortOrder: 2804,
      remark: 'V2804 encrypted account'
    });
    accountIds.push(account.data.id);
    objectIds.add(account.data.id);

    const reversalAppleId = `v2804.reversal.${suffix}@example.com`;
    const reversalAccount = await api(tokens.admin, 'POST', '/id-business-v2/accounts', {
      appleId: reversalAppleId,
      countryOptionId: country.id,
      statusOptionId: normalStatus.id,
      supplierOptionId: idSupplier.id,
      purchaseCost: '10',
      sortOrder: 2805,
      remark: 'V2804 reversal account'
    });
    accountIds.push(reversalAccount.data.id);
    objectIds.add(reversalAccount.data.id);

    const giftCardCode = `V2804${suffix}MAINCARD`;
    const giftCard = await creditGiftCard(
      tokens.admin,
      account.data.id,
      topupSupplier.id,
      giftCardCode,
      'main',
      '100'
    );
    const reversalGiftCardCode = `V2804${suffix}REVERSAL`;
    const reversalGiftCard = await creditGiftCard(
      tokens.admin,
      reversalAccount.data.id,
      topupSupplier.id,
      reversalGiftCardCode,
      'reversal',
      '5'
    );
    const reversed = await api(
      tokens.admin,
      'POST',
      `/id-business-v2/gift-cards/${reversalGiftCard.giftCard.id}/reversals`,
      {
        action: 'withdrawn',
        reason: 'V2804 isolated accounting reversal',
        idempotencyKey: `v2804-reversal-${suffix}`
      }
    );
    objectIds.add(reversed.data.ledgerEntry.id);

    const createOrderInput = (marker, websiteAccount, idempotencyKey, sortOrder) => {
      const openedAt = new Date();
      return {
        customerId: customer.data.id,
        serviceOptionId: service.id,
        accountId: account.data.id,
        settlementPlatformOptionId: settlementPlatform.id,
        platformOrderNo: `V2804-${marker}-${suffix}`,
        websiteAccount,
        receivedAmount: '100',
        balanceAmount: '20',
        openedAt: openedAt.toISOString(),
        dueAt: new Date(openedAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        lockScope: 'by_service',
        idempotencyKey,
        sortOrder,
        remark: `V2804 ${marker} order`
      };
    };

    const refundWebsiteAccount = `v2804.refund.${suffix}@example.com`;
    const refundOrder = await createOrder(
      tokens.admin,
      createOrderInput('REFUND', refundWebsiteAccount, `v2804-refund-order-${suffix}`, 2804)
    );
    const refundConsumption = await api(
      tokens.admin,
      'POST',
      `/id-business-v2/orders/${refundOrder.order.id}/consume-balance`,
      { idempotencyKey: `v2804-refund-consume-${suffix}` }
    );
    objectIds.add(refundConsumption.data.ledgerEntry.id);
    const refunded = await api(
      tokens.admin,
      'POST',
      `/id-business-v2/orders/${refundOrder.order.id}/refund`,
      {
        refundCostAmount: '3',
        reason: 'V2804 real refund audit',
        restoreBalance: true,
        idempotencyKey: `v2804-refund-${suffix}`
      }
    );
    if (refunded.data.reversalLedger?.id) objectIds.add(refunded.data.reversalLedger.id);
    await api(tokens.admin, 'DELETE', `/id-business-v2/orders/${refundOrder.order.id}`, {
      reason: 'V2804 real soft delete audit'
    });

    const renewalWebsiteAccount = `v2804.renewal.${suffix}@example.com`;
    const renewalOrder = await createOrder(
      tokens.admin,
      createOrderInput('RENEWAL', renewalWebsiteAccount, `v2804-renewal-order-${suffix}`, 2805)
    );
    const renewalConsumption = await api(
      tokens.admin,
      'POST',
      `/id-business-v2/orders/${renewalOrder.order.id}/consume-balance`,
      { idempotencyKey: `v2804-renewal-consume-${suffix}` }
    );
    objectIds.add(renewalConsumption.data.ledgerEntry.id);
    const completed = await api(
      tokens.admin,
      'POST',
      `/id-business-v2/orders/${renewalOrder.order.id}/complete`
    );
    activationIds.push(completed.data.activation.id);
    objectIds.add(completed.data.activation.id);

    const retryOperation = await prisma.idBusinessV2RenewalOperation.create({
      data: {
        sourceActivationId: completed.data.activation.id,
        accountId: account.data.id,
        operationType: 'cancel',
        status: 'failed',
        idempotencyKey: `v2804_retry_${suffix}`,
        requestFingerprint: sha256(`v2804_retry_${suffix}`),
        requestReason: 'V2804 retry audit',
        workerAttemptCount: 1,
        workerStartedAt: new Date(),
        workerFinishedAt: new Date(),
        workerErrorCode: 'v2804_isolated_failure',
        workerMessage: 'V2804 isolated worker failure',
        createdByUserId: credentials.admin.id,
        updatedByUserId: credentials.admin.id
      }
    });
    renewalOperationIds.push(retryOperation.id);
    objectIds.add(retryOperation.id);
    const retryResult = await api(
      tokens.admin,
      'POST',
      `/id-business-v2/renewals/operations/${retryOperation.id}/retry-worker`
    );
    assert.equal(retryResult.data.appleOfficialExecuted, false, 'Worker 重试伪造官网执行成功');

    let retriedFailure = null;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const operation = await prisma.idBusinessV2RenewalOperation.findUnique({
        where: { id: retryOperation.id }
      });
      if (
        operation &&
        ['failed', 'waiting_manual', 'waiting_verification'].includes(operation.status)
      ) {
        retriedFailure = operation;
        break;
      }
      await sleep(250);
    }
    assert.ok(retriedFailure, 'Worker 重试未在 30 秒内进入可处置失败状态');
    assert.equal(
      retriedFailure.appleOfficialExecuted,
      false,
      'Worker 重试失败状态伪造官网执行成功'
    );
    const failureResolution = await api(
      tokens.admin,
      'POST',
      `/id-business-v2/renewals/operations/${retryOperation.id}/resolve-failure`,
      {
        reason: 'V2804 close failed operation without official evidence',
        idempotencyKey: `v2804-resolve-${suffix}`
      }
    );
    assert.equal(failureResolution.data.status, 'cancelled');
    assert.equal(failureResolution.data.appleOfficialExecuted, false);

    const financeRevealCases = [
      ['appleId', appleId],
      ['password', applePassword],
      ['phone', accountPhone],
      ['securityInfo', securityInfo]
    ];
    for (const [field] of financeRevealCases) {
      await expectStatus(
        tokens.finance,
        'POST',
        `/id-business-v2/accounts/${account.data.id}/reveal-secret`,
        403,
        { field, reason: 'V2804 finance must be denied' }
      );
    }
    await expectStatus(
      tokens.finance,
      'POST',
      `/id-business-v2/customers/${customer.data.id}/reveal-phone`,
      403,
      { reason: 'V2804 finance must be denied' }
    );
    await expectStatus(
      tokens.sensitive,
      'POST',
      `/id-business-v2/accounts/${account.data.id}/reveal-secret`,
      400,
      { field: 'password', reason: ' ' }
    );

    const mismatchedApproval = await createApprovedAccess({
      requesterId: credentials.sensitive.id,
      approverId: credentials.admin.id,
      module: 'id_business_v2_account',
      fieldName: 'appleId',
      objectType: 'id_business_v2_account',
      objectId: account.data.id,
      reason: 'V2804 mismatched approval'
    });
    await expectStatus(
      tokens.sensitive,
      'POST',
      `/id-business-v2/accounts/${account.data.id}/reveal-secret`,
      400,
      {
        field: 'password',
        reason: 'V2804 mismatched approval',
        approvalId: mismatchedApproval.id
      }
    );

    for (const [field, plaintext] of financeRevealCases) {
      await revealAndVerify({
        token: tokens.sensitive,
        requesterId: credentials.sensitive.id,
        approverId: credentials.admin.id,
        path: `/id-business-v2/accounts/${account.data.id}/reveal-secret`,
        field,
        resultKey: 'value',
        plaintext,
        module: 'id_business_v2_account',
        fieldName: field,
        objectType: 'id_business_v2_account',
        objectId: account.data.id,
        auditAction: 'id_business_v2.account.secret.reveal'
      });
    }
    await revealAndVerify({
      token: tokens.sensitive,
      requesterId: credentials.sensitive.id,
      approverId: credentials.admin.id,
      path: `/id-business-v2/customers/${customer.data.id}/reveal-phone`,
      field: null,
      resultKey: 'phone',
      plaintext: customerPhone,
      module: 'id_business_v2_customer',
      fieldName: 'phone',
      objectType: 'id_business_v2_customer',
      objectId: customer.data.id,
      auditAction: 'id_business_v2.customer.phone.reveal'
    });

    const duplicate = await rawRequest('/id-business-v2/accounts', {
      token: tokens.admin,
      method: 'POST',
      body: JSON.stringify({
        appleId,
        countryOptionId: country.id,
        statusOptionId: normalStatus.id
      })
    });
    assert.equal(duplicate.response.status, 409, '重复 Apple ID 应返回 409');

    const [accountList, accountDetail, customerList, customerDetail, giftCardRecords, orderList] =
      await Promise.all([
        api(tokens.finance, 'GET', '/id-business-v2/accounts?page=1&pageSize=100'),
        api(tokens.finance, 'GET', `/id-business-v2/accounts/${account.data.id}`),
        api(tokens.finance, 'GET', '/id-business-v2/customers?page=1&pageSize=100'),
        api(tokens.finance, 'GET', `/id-business-v2/customers/${customer.data.id}`),
        api(
          tokens.finance,
          'GET',
          `/id-business-v2/gift-cards/records?accountId=${account.data.id}&page=1&pageSize=100`
        ),
        api(tokens.finance, 'GET', '/id-business-v2/orders?page=1&pageSize=100')
      ]);

    const storedCustomer = await prisma.idBusinessV2Customer.findUniqueOrThrow({
      where: { id: customer.data.id }
    });
    const storedAccount = await prisma.idBusinessV2Account.findUniqueOrThrow({
      where: { id: account.data.id }
    });
    const storedGiftCard = await prisma.idBusinessV2GiftCard.findUniqueOrThrow({
      where: { id: giftCard.giftCard.id }
    });
    const storedOrder = await prisma.idBusinessV2Order.findUniqueOrThrow({
      where: { id: renewalOrder.order.id }
    });

    assert.notEqual(storedCustomer.phoneEncrypted, customerPhone);
    assert.notEqual(storedCustomer.phoneHash, customerPhone);
    assert.notEqual(storedAccount.appleIdEncrypted, appleId);
    assert.notEqual(storedAccount.appleIdHash, appleId);
    assert.notEqual(storedAccount.passwordEncrypted, applePassword);
    assert.notEqual(storedAccount.phoneEncrypted, accountPhone);
    assert.notEqual(storedAccount.securityInfoEncrypted, securityInfo);
    assert.notEqual(storedGiftCard.codeEncrypted, giftCardCode);
    assert.notEqual(storedGiftCard.codeHash, giftCardCode);
    assert.notEqual(storedOrder.websiteAccountEncrypted, renewalWebsiteAccount);
    assert.notEqual(storedOrder.websiteAccountHash, renewalWebsiteAccount);

    const secrets = [
      customerPhone,
      appleId,
      applePassword,
      accountPhone,
      securityInfo,
      reversalAppleId,
      giftCardCode,
      reversalGiftCardCode,
      refundWebsiteAccount,
      renewalWebsiteAccount
    ];
    const defaultReadPayload = serialize([
      accountList.data,
      accountDetail.data,
      customerList.data,
      customerDetail.data,
      giftCardRecords.data,
      orderList.data
    ]);
    for (const secret of secrets) {
      assert.equal(defaultReadPayload.includes(secret), false, '列表或详情响应泄露敏感明文');
    }

    const exchangeStartedAt = new Date();
    const exchange = await rawRequest('/id-business-v2/exchange-rates/collect', {
      token: tokens.operation,
      method: 'POST'
    });
    assert.notEqual(exchange.response.status, 401, '人工汇率采集错误返回 401');
    assert.notEqual(exchange.response.status, 403, '运营账号没有人工汇率采集权限');
    const exchangeAudit = await prisma.auditLog.findFirst({
      where: {
        userId: credentials.operation.id,
        action: {
          in: [
            'id_business_v2.exchange_rate.collect.success',
            'id_business_v2.exchange_rate.collect.failed'
          ]
        },
        createdAt: { gte: exchangeStartedAt }
      },
      orderBy: { createdAt: 'desc' }
    });
    assert.ok(exchangeAudit, '人工汇率采集缺少成功或失败审计');

    const requiredAuditActions = [
      'id_business_v2.gift_card.withdrawn',
      'id_business_v2.order.refund',
      'id_business_v2.order.delete',
      'id_business_v2.renewal.worker.retry',
      'id_business_v2.renewal.failure.resolve'
    ];
    const actionCounts = await prisma.auditLog.groupBy({
      by: ['action'],
      where: {
        action: { in: requiredAuditActions },
        createdAt: { gte: startedAt }
      },
      _count: { _all: true }
    });
    for (const action of requiredAuditActions) {
      assert.ok(
        actionCounts.some((entry) => entry.action === action && entry._count._all > 0),
        `${action} 缺少真实审计`
      );
    }

    const [audits, sensitiveAccessLogs] = await Promise.all([
      prisma.auditLog.findMany({
        where: { createdAt: { gte: startedAt } }
      }),
      prisma.sensitiveAccessLog.findMany({
        where: { createdAt: { gte: startedAt } }
      })
    ]);
    const auditText = serialize([audits, sensitiveAccessLogs]);
    const responseText = responseBodiesToScan.map((item) => item.text).join('\n');
    assert.ok(existsSync(applicationLogPath), 'V2804 隔离 API 日志文件不存在');
    const applicationLogText = readFileSync(applicationLogPath, 'utf8');
    for (const secret of secrets) {
      assert.equal(auditText.includes(secret), false, '审计或敏感访问日志泄露明文');
      assert.equal(responseText.includes(secret), false, '默认响应或错误响应泄露明文');
      assert.equal(applicationLogText.includes(secret), false, '应用日志泄露敏感明文');
    }
    assert.equal(serialize(audits).includes('sourceAdId'), false, '人工汇率审计记录了商家报价身份');

    const ui = await runUiChecks(credentials, {
      accountMasked: account.data.appleIdMasked,
      customerName,
      secrets
    });

    summary = {
      ok: true,
      checkedAt: new Date().toISOString(),
      apiBaseUrl,
      database: 'v2804_acceptance',
      checks: {
        roleAccountsAuthenticated: ['admin', 'operation', 'finance', 'technician', 'minimum'],
        unauthenticatedRoutesReturn401: true,
        rolePermissionMatrixPassed: true,
        authenticatedSelectorsReadableWithoutManagementPermission: true,
        sensitiveFieldsEncryptedAndHashedAtRest: true,
        listsDetailsErrorsAndAuditsContainNoPlaintext: true,
        perFieldPermissionAndReasonRequired: true,
        approvedAccessLinkedToOperatorAndAudit: true,
        giftCardAndWebsiteAccountHaveNoDefaultPlaintextResponse: true,
        accountingReversalAudited: true,
        refundAudited: true,
        softDeleteAudited: true,
        workerRetryAuditedWithoutOfficialSuccess: true,
        failureResolutionAuditedWithoutOfficialSuccess: true,
        manualExchangeCollectionSuccessOrFailureAudited: true,
        fullResponseAuditAndApplicationLogLeakScanPassed: true
      },
      ui,
      secretSetFingerprint: sha256(secrets.join('|')),
      boundary:
        'Full plaintext appeared only in five controlled reveal responses after independent permission, reason, and matching approval checks.'
    };
  } catch (error) {
    primaryError = error;
  } finally {
    if (!keepData) {
      try {
        await cleanup();
      } catch (cleanupError) {
        if (!primaryError) primaryError = cleanupError;
      }
    }
    await prisma.$disconnect();
  }

  if (primaryError) throw primaryError;
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
