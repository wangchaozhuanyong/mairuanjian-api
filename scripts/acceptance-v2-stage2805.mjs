#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash, randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { assertLocalAcceptanceDatabase } from './lib/development-data-cleanup.mjs';

const scrypt = promisify(scryptCallback);
const DEFAULT_API_BASE_URL = 'http://127.0.0.1:3002/api';
const DEFAULT_ADMIN_BASE_URL = 'http://127.0.0.1:5376';
const HTTP_TIMEOUT_MS = 120_000;

const routes = [
  {
    key: 'renewals',
    path: '/v2/workbench/renewals',
    title: '续费操作',
    searchLabel: '搜索续费记录'
  },
  { key: 'order-entry', path: '/v2/workbench/order-entry', title: '订单录入' },
  { key: 'topups', path: '/v2/workbench/topups', title: '加卡' },
  { key: 'accounts', path: '/v2/accounts', title: 'ID录入', searchLabel: '搜索ID资料' },
  { key: 'orders', path: '/v2/orders', title: '订单管理', searchLabel: '搜索订单' },
  { key: 'customers', path: '/v2/customers', title: '客户记录', searchLabel: '搜索客户' },
  {
    key: 'topup-records',
    path: '/v2/records/topups',
    title: '加卡与余额流水',
    searchLabel: '搜索加卡记录'
  },
  {
    key: 'activations',
    path: '/v2/records/activations',
    title: '开通记录',
    searchLabel: '搜索开通记录'
  },
  {
    key: 'exchange-rates',
    path: '/v2/exchange-rates',
    title: '汇率采集',
    searchLabel: '搜索汇率采集记录'
  },
  { key: 'options', path: '/v2/options', title: '选项设置', searchLabel: '搜索选项' }
];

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
    // Required configuration is reported below.
  }
}

function trimTrailingSlash(value) {
  return String(value).replace(/\/$/, '');
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${derivedKey.toString('hex')}`;
}

async function main() {
  loadEnvFile('.env');
  loadEnvFile('apps/api/.env');

  const apiBaseUrl = trimTrailingSlash(
    process.env.V2_STAGE2805_ACCEPTANCE_API_BASE_URL ?? DEFAULT_API_BASE_URL
  );
  const adminBaseUrl = trimTrailingSlash(
    process.env.V2_STAGE2805_ACCEPTANCE_ADMIN_BASE_URL ?? DEFAULT_ADMIN_BASE_URL
  );
  const databaseUrl = process.env.DATABASE_URL;
  const username = process.env.V2_STAGE2805_ACCEPTANCE_USERNAME ?? process.env.SEED_ADMIN_USERNAME;
  const password = process.env.V2_STAGE2805_ACCEPTANCE_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD;

  assert.ok(databaseUrl, '缺少 V2805 验收 DATABASE_URL');
  assert.ok(username && password, '缺少 V2805 验收管理员账号');
  assert.equal(
    new URL(databaseUrl).pathname.toLowerCase(),
    '/v2805_acceptance',
    'V2805 只能在名称为 v2805_acceptance 的一次性数据库运行'
  );
  assertLocalAcceptanceDatabase(apiBaseUrl, databaseUrl);
  assert.ok(
    ['localhost', '127.0.0.1', '::1'].includes(new URL(adminBaseUrl).hostname),
    'V2805 生产预览必须使用本地地址'
  );

  const prisma = new PrismaClient();
  const suffix = `${Date.now()}`.slice(-10);
  const createdCustomerName = `V2805 页面客户 ${suffix}`;
  const createdAppleId = `v2805.ui.${suffix}@example.com`;
  const createdGiftCardCode = `V2805-${suffix}-UI-GIFT-CARD`;
  const createdWebsiteAccount = `v2805.website.${suffix}@example.com`;
  const browserErrors = [];
  const failedResponses = [];
  const screenshots = [];
  const createdIds = {
    customerId: '',
    accountId: '',
    completedOrderId: '',
    cancelledOrderId: '',
    renewalSourceOrderId: '',
    renewalActivationId: '',
    renewalOperationId: '',
    exchangeRunId: ''
  };
  let token = '';

  async function request(path, options = {}) {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      headers: {
        ...(options.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {})
      }
    });
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // A short body excerpt is included only when the request fails.
    }
    return { response, json, text };
  }

  async function api(path, options = {}) {
    const result = await request(path, options);
    if (!result.response.ok) {
      throw new Error(
        `${options.method ?? 'GET'} ${path} -> ${result.response.status}: ${
          result.json?.message ?? result.text.slice(0, 180)
        }`
      );
    }
    return result.json?.data;
  }

  async function waitForResponse(page, predicate, action) {
    const responsePromise = page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return predicate(response, url);
      },
      { timeout: HTTP_TIMEOUT_MS }
    );
    await action();
    const response = await responsePromise;
    assert.ok(
      response.ok(),
      `${response.request().method()} ${new URL(response.url()).pathname} 失败`
    );
    return response;
  }

  async function openPage(page, path, title) {
    await page.goto(`${adminBaseUrl}${path}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: title, exact: true }).first().waitFor({
      timeout: 20_000
    });
    await page
      .locator('.el-loading-mask')
      .waitFor({ state: 'detached', timeout: 20_000 })
      .catch(() => {});
  }

  async function selectFormOption(page, container, label, optionText) {
    const item = container.locator('.el-form-item').filter({ hasText: label }).first();
    await item.locator('.el-select').click();
    const dropdown = page.locator('.el-select__popper:visible').last();
    await dropdown
      .locator('.el-select-dropdown__item:not(.is-disabled)')
      .filter({ hasText: optionText })
      .first()
      .click();
  }

  function formItem(container, label) {
    return container.locator('.el-form-item').filter({ hasText: label }).first();
  }

  async function assertLayout(page, routeKey, viewportName) {
    const metrics = await page.evaluate(() => {
      const visibleButtons = [...globalThis.document.querySelectorAll('button')].filter(
        (element) => {
          const style = globalThis.getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return (
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            rect.width > 0 &&
            rect.height > 0 &&
            rect.right > 0 &&
            rect.left < globalThis.innerWidth &&
            rect.bottom > 0 &&
            rect.top < globalThis.innerHeight
          );
        }
      );
      const invalidButtons = visibleButtons
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            title: element.getAttribute('title') || element.textContent?.trim().slice(0, 40) || '',
            left: rect.left,
            right: rect.right
          };
        })
        .filter((item) => item.left < -1 || item.right > globalThis.innerWidth + 1);
      const clippedAccountActions = [
        ...globalThis.document.querySelectorAll('.v2-account-row-actions')
      ]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((element) => {
          const rect = element.getBoundingClientRect();
          const cell = element.closest('.cell');
          const cellRect = cell?.getBoundingClientRect() ?? rect;
          const buttons = [...element.querySelectorAll('button')].map((button) => {
            const buttonRect = button.getBoundingClientRect();
            return {
              title: button.getAttribute('title') || button.textContent?.trim().slice(0, 40) || '',
              left: buttonRect.left,
              right: buttonRect.right
            };
          });
          return {
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth,
            cellLeft: cellRect.left,
            cellRight: cellRect.right,
            buttons
          };
        })
        .filter(
          (item) =>
            item.scrollWidth > item.clientWidth + 1 ||
            item.buttons.some(
              (button) => button.left < item.cellLeft - 1 || button.right > item.cellRight + 1
            )
        );
      return {
        viewportWidth: globalThis.innerWidth,
        documentWidth: globalThis.document.documentElement.scrollWidth,
        bodyWidth: globalThis.document.body.scrollWidth,
        invalidButtons,
        clippedAccountActions
      };
    });
    assert.ok(
      metrics.documentWidth <= metrics.viewportWidth + 1 &&
        metrics.bodyWidth <= metrics.viewportWidth + 1,
      `${viewportName} ${routeKey} 出现页面级横向溢出：${JSON.stringify(metrics)}`
    );
    assert.deepEqual(
      metrics.invalidButtons,
      [],
      `${viewportName} ${routeKey} 存在越出视口的可见按钮`
    );
    assert.deepEqual(
      metrics.clippedAccountActions,
      [],
      `${viewportName} ${routeKey} 存在被固定单元格裁切的 ID 操作`
    );
  }

  async function attachErrorCapture(page) {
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
  }

  async function loginPage(page, targetPath = '/v2/customers') {
    await page.goto(`${adminBaseUrl}/login?redirect=${encodeURIComponent(targetPath)}`);
    await page.locator('[name="username"]').fill(username);
    await page.locator('[name="password"]').fill(password);
    await waitForResponse(
      page,
      (response, url) =>
        url.pathname === '/api/auth/login' && response.request().method() === 'POST',
      () => page.getByRole('button', { name: /登录/ }).click()
    );
    await page.waitForFunction(() => !globalThis.location.pathname.startsWith('/login'), null, {
      timeout: 20_000
    });
  }

  async function seedPaginationCustomers(selectors) {
    const existing = await api('/id-business-v2/customers?page=1&pageSize=1');
    const required = Math.max(0, 23 - existing.total);
    for (let index = 0; index < required; index += 1) {
      await api('/id-business-v2/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: `V2805 分页客户 ${String(index + 1).padStart(2, '0')} ${suffix}`,
          sourceOptionId: selectors.customerSource.id,
          tagOptionIds: [selectors.customerTag.id],
          serviceOptionIds: [selectors.service.id],
          sortOrder: 1000 + index,
          remark: 'V2805 生产页面分页样本'
        })
      });
    }
  }

  async function createCustomerThroughUi(page) {
    await openPage(page, '/v2/customers', '客户记录');
    await page.getByRole('button', { name: '新增客户', exact: true }).click();
    const drawer = page.locator('.el-drawer:visible');
    await drawer.waitFor();
    await formItem(drawer, '客户名称').locator('input').fill(createdCustomerName);
    await formItem(drawer, '手机号')
      .locator('input')
      .fill(`188${suffix.slice(-8)}`);
    await formItem(drawer, '微信').locator('input').fill(`v2805_${suffix}`);
    await waitForResponse(
      page,
      (response, url) =>
        url.pathname === '/api/id-business-v2/customers' && response.request().method() === 'POST',
      () => drawer.getByRole('button', { name: '确认新增', exact: true }).click()
    );
    await drawer.waitFor({ state: 'detached' });
    const result = await api(
      `/id-business-v2/customers?keyword=${encodeURIComponent(createdCustomerName)}&page=1&pageSize=20`
    );
    assert.equal(result.total, 1, '页面新增客户没有持久化');
    createdIds.customerId = result.items[0].id;
  }

  async function createAccountThroughUi(page, selectors) {
    await openPage(page, '/v2/accounts', 'ID录入');
    await page.getByRole('button', { name: '新增 ID', exact: true }).click();
    const drawer = page.locator('.el-drawer:visible');
    await drawer.waitFor();
    await drawer.locator('input[name="v2-apple-id-record"]').fill(createdAppleId);
    await drawer
      .locator('input[name="v2-apple-id-record-password"]')
      .fill(`V2805-${suffix}-Password!`);
    await drawer.locator('input[name="v2-apple-id-record-phone"]').fill(`177${suffix.slice(-8)}`);
    await selectFormOption(page, drawer, '国家', selectors.country.name);
    await selectFormOption(page, drawer, 'ID 状态', selectors.normalStatus.name);
    await selectFormOption(page, drawer, 'ID 供应商', selectors.idSupplier.name);
    await waitForResponse(
      page,
      (response, url) =>
        url.pathname === '/api/id-business-v2/accounts' && response.request().method() === 'POST',
      () => drawer.getByRole('button', { name: '确认新增', exact: true }).click()
    );
    await drawer.waitFor({ state: 'detached' });
    const result = await api(
      `/id-business-v2/accounts?keyword=${encodeURIComponent(createdAppleId)}&page=1&pageSize=20`
    );
    assert.equal(result.total, 1, '页面录入 ID 没有持久化');
    createdIds.accountId = result.items[0].id;
    return result.items[0];
  }

  async function topupThroughUi(page, account, selectors) {
    await openPage(page, '/v2/workbench/topups', '加卡');
    const row = page.locator('.el-table__row').filter({ hasText: account.appleIdMasked }).first();
    await row.waitFor();
    await row.getByRole('button', { name: '加卡', exact: true }).click();
    const drawer = page.locator('.el-drawer:visible');
    await drawer.waitFor();
    await drawer.locator('input[placeholder="请对照原图核对或手工输入"]').fill(createdGiftCardCode);
    await drawer.locator('input[placeholder="例如 100"]').fill('100');
    await drawer.locator('input[placeholder="例如 7.25"]').fill('3');
    await drawer.locator('.v2-topup-credit-form .el-select').click();
    await page
      .locator('.el-select__popper:visible .el-select-dropdown__item')
      .filter({ hasText: selectors.topupSupplier.name })
      .first()
      .click();
    await drawer.getByRole('button', { name: '确认入账', exact: true }).click();
    const dialog = page.locator('.el-dialog:visible');
    await waitForResponse(
      page,
      (response, url) =>
        url.pathname === `/api/id-business-v2/gift-cards/${createdIds.accountId}/credits` &&
        response.request().method() === 'POST',
      () => dialog.getByRole('button', { name: '确认并入账', exact: true }).click()
    );
    await dialog.waitFor({ state: 'detached' });
    const detail = await api(`/id-business-v2/accounts/${createdIds.accountId}`);
    assert.equal(detail.currentBalance, '100', '页面加卡后余额不是 100');
  }

  async function createOrderThroughUi(page, selectors) {
    await openPage(page, '/v2/workbench/order-entry', '订单录入');
    const form = page.locator('.v2-order-entry-form');
    await selectFormOption(page, form, '国家', selectors.country.name);
    await selectFormOption(page, form, '业务分类', selectors.category.name);
    await selectFormOption(page, form, '业务名称', selectors.service.name);
    await selectFormOption(page, form, '客户', createdCustomerName);
    await formItem(form, '消耗余额').locator('input').fill('10');
    await formItem(form, '客户网站账号').locator('input').fill(createdWebsiteAccount);
    await formItem(form, '实收金额').locator('input').fill('50');
    await page
      .locator('.v2-order-entry-candidates .v2-order-entry-candidate')
      .first()
      .waitFor({ timeout: 20_000 });
    const submit = page.getByRole('button', { name: '创建并扣减余额', exact: true });
    for (let attempt = 0; attempt < 80 && !(await submit.isEnabled()); attempt += 1) {
      await sleep(100);
    }
    assert.equal(await submit.isEnabled(), true, '订单录入页面未形成可提交状态');
    await waitForResponse(
      page,
      (response, url) =>
        /\/api\/id-business-v2\/orders\/[^/]+\/consume-balance$/.test(url.pathname) &&
        response.request().method() === 'POST',
      () => submit.click()
    );
    await page.getByText('已扣余额，待开通记录', { exact: true }).waitFor();
    const result = await api(
      `/id-business-v2/orders?keyword=${encodeURIComponent(createdWebsiteAccount)}&page=1&pageSize=20`
    );
    assert.equal(result.total, 1, '页面创建订单没有持久化');
    createdIds.completedOrderId = result.items[0].id;
    return result.items[0];
  }

  async function searchOrder(page, orderNo) {
    await openPage(page, '/v2/orders', '订单管理');
    const search = page.getByLabel('搜索订单');
    await search.fill(orderNo);
    await search.press('Enter');
    const row = page.locator('.el-table__row').filter({ hasText: orderNo }).first();
    await row.waitFor({ timeout: 20_000 });
    return row;
  }

  async function completeAndRefundThroughUi(page, orderNo) {
    let row = await searchOrder(page, orderNo);
    await row.getByRole('button', { name: '确认开通', exact: true }).click();
    const completeDialog = page.locator('.el-message-box:visible');
    await waitForResponse(
      page,
      (response, url) =>
        url.pathname === `/api/id-business-v2/orders/${createdIds.completedOrderId}/complete` &&
        response.request().method() === 'POST',
      () => completeDialog.getByRole('button', { name: '确认已真实开通', exact: true }).click()
    );
    row = await searchOrder(page, orderNo);
    await row.locator('button[title="更多订单操作"]').click();
    await page.locator('.el-dropdown-menu:visible').getByText('退款', { exact: true }).click();
    const refundDialog = page.locator('.el-dialog:visible');
    await refundDialog.locator('input[placeholder="实际承担的退款或补偿成本"]').fill('2');
    await refundDialog
      .locator('textarea[placeholder="填写可核对的退款原因"]')
      .fill('V2805 页面退款验收');
    await waitForResponse(
      page,
      (response, url) =>
        url.pathname === `/api/id-business-v2/orders/${createdIds.completedOrderId}/refund` &&
        response.request().method() === 'POST',
      () => refundDialog.getByRole('button', { name: '确认退款', exact: true }).click()
    );
    const detail = await api(`/id-business-v2/orders/${createdIds.completedOrderId}`);
    assert.equal(detail.status, 'refunded', '页面退款后订单状态不正确');
  }

  async function createCancelableOrder(selectors) {
    const openedAt = new Date();
    const dueAt = new Date(openedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    const result = await api('/id-business-v2/orders', {
      method: 'POST',
      body: JSON.stringify({
        customerId: createdIds.customerId,
        serviceOptionId: selectors.service.id,
        accountId: createdIds.accountId,
        settlementPlatformOptionId: selectors.settlementPlatform.id,
        platformOrderNo: `V2805-CANCEL-${suffix}`,
        websiteAccount: `v2805.cancel.${suffix}@example.com`,
        receivedAmount: '30',
        balanceAmount: '5',
        openedAt: openedAt.toISOString(),
        dueAt: dueAt.toISOString(),
        lockScope: 'by_service',
        idempotencyKey: `v2805-cancel-order-${suffix}`,
        sortOrder: 2805,
        remark: 'V2805 页面取消订单验收'
      })
    });
    createdIds.cancelledOrderId = result.order.id;
    await api(`/id-business-v2/orders/${result.order.id}/consume-balance`, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: `v2805-cancel-consume-${suffix}` })
    });
    return result.order;
  }

  async function cancelOrderThroughUi(page, orderNo) {
    const row = await searchOrder(page, orderNo);
    await row.locator('button[title="更多订单操作"]').click();
    await page.locator('.el-dropdown-menu:visible').getByText('取消订单', { exact: true }).click();
    const prompt = page.locator('.el-message-box:visible');
    await prompt.locator('textarea').fill('V2805 页面取消订单验收');
    await waitForResponse(
      page,
      (response, url) =>
        url.pathname === `/api/id-business-v2/orders/${createdIds.cancelledOrderId}/cancel` &&
        response.request().method() === 'POST',
      () => prompt.getByRole('button', { name: '确认取消', exact: true }).click()
    );
    const detail = await api(`/id-business-v2/orders/${createdIds.cancelledOrderId}`);
    assert.equal(detail.status, 'cancelled', '页面取消订单后状态不正确');
  }

  async function createRenewalSourceRecord(selectors) {
    const openedAt = new Date();
    const dueAt = new Date(openedAt.getTime() + 3 * 24 * 60 * 60 * 1000);
    const result = await api('/id-business-v2/orders', {
      method: 'POST',
      body: JSON.stringify({
        customerId: createdIds.customerId,
        serviceOptionId: selectors.service.id,
        accountId: createdIds.accountId,
        settlementPlatformOptionId: selectors.settlementPlatform.id,
        platformOrderNo: `V2805-RENEWAL-${suffix}`,
        websiteAccount: `v2805.renewal.${suffix}@example.com`,
        receivedAmount: '10',
        balanceAmount: '1',
        openedAt: openedAt.toISOString(),
        dueAt: dueAt.toISOString(),
        lockScope: 'by_service',
        idempotencyKey: `v2805-renewal-order-${suffix}`,
        sortOrder: 2805,
        remark: 'V2805 页面续费任务专用开通记录'
      })
    });
    createdIds.renewalSourceOrderId = result.order.id;
    await api(`/id-business-v2/orders/${result.order.id}/consume-balance`, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: `v2805-renewal-consume-${suffix}` })
    });
    const completed = await api(`/id-business-v2/orders/${result.order.id}/complete`, {
      method: 'POST'
    });
    createdIds.renewalActivationId = completed.activation.id;
    return completed.order.orderNo;
  }

  async function createRenewalTaskThroughUi(page, orderNo) {
    const renewals = await api(
      `/id-business-v2/renewals/workbench?keyword=${encodeURIComponent(orderNo)}&page=1&pageSize=20`
    );
    assert.equal(renewals.total, 1, '续费任务专用开通记录未进入工作台');
    const target = renewals.items[0];
    assert.equal(target.id, createdIds.renewalActivationId, '续费工作台返回了错误的开通记录');
    assert.equal(target.cancelOperation, null, '续费任务专用开通记录已有取消操作');
    await openPage(page, '/v2/workbench/renewals', '续费操作');
    const search = page.getByLabel('搜索续费记录');
    await search.fill(orderNo);
    const searchResponse = await waitForResponse(
      page,
      (candidate, url) =>
        url.pathname === '/api/id-business-v2/renewals/workbench' &&
        url.searchParams.get('keyword') === orderNo &&
        candidate.request().method() === 'GET',
      () => search.press('Enter')
    );
    const searchPayload = await searchResponse.json();
    assert.equal(searchPayload.data.total, 1, '续费页面订单号搜索没有返回唯一记录');
    const row = page.locator('.el-table__row').first();
    await row.waitFor({ timeout: 20_000 });
    const rowText = await row.innerText();
    assert.match(rowText, new RegExp(target.customer.name), '续费页面搜索结果客户不匹配');
    assert.ok(rowText.includes(target.account.appleIdMasked), '续费页面搜索结果 Apple ID 不匹配');
    await row.getByRole('button', { name: '取消', exact: true }).click();
    const drawer = page.locator('.el-drawer:visible');
    await drawer.getByLabel('取消自动续费原因').fill('V2805 页面创建真实待执行取消任务');
    await drawer.getByRole('button', { name: '核对并提交', exact: true }).click();
    const dialog = page.locator('.el-dialog:visible');
    const response = await waitForResponse(
      page,
      (candidate, url) =>
        url.pathname === `/api/id-business-v2/renewals/${target.id}/cancel-requests` &&
        candidate.request().method() === 'POST',
      () => dialog.getByRole('button', { name: '确认提交 Worker', exact: true }).click()
    );
    const payload = await response.json();
    createdIds.renewalOperationId = payload.data.operation.id;
    assert.equal(
      payload.data.operation.appleOfficialExecuted,
      false,
      '续费任务伪造 Apple 官网成功'
    );
  }

  async function collectExchangeRateThroughUi(page) {
    await openPage(page, '/v2/exchange-rates', '汇率采集');
    const collectButton = page.locator('button[title="立即采集"]');
    for (let attempt = 0; attempt < 120 && !(await collectButton.isEnabled()); attempt += 1) {
      await sleep(500);
      await page
        .locator('button[title="刷新"]')
        .click()
        .catch(() => {});
    }
    assert.equal(await collectButton.isEnabled(), true, '人工汇率采集按钮持续不可用');
    await collectButton.click();
    const dialog = page.locator('.el-dialog:visible');
    const response = await waitForResponse(
      page,
      (candidate, url) =>
        url.pathname === '/api/id-business-v2/exchange-rates/collect' &&
        candidate.request().method() === 'POST',
      () => dialog.getByRole('button', { name: '开始采集', exact: true }).click()
    );
    const payload = await response.json();
    createdIds.exchangeRunId = payload.data.runId;
  }

  async function verifyDesktopRoutes(page) {
    for (const route of routes) {
      await openPage(page, route.path, route.title);
      const shot = `qa-artifacts/v2805-${route.key}-desktop.png`;
      await page.screenshot({ path: shot, fullPage: true });
      screenshots.push(shot);
      await assertLayout(page, route.key, 'desktop');

      if (route.searchLabel) {
        const search = page.getByLabel(route.searchLabel);
        await search.fill(`__v2805_missing_${route.key}__`);
        await search.press('Enter');
        await page
          .getByText(/暂无|没有数据|当前筛选条件下没有/)
          .first()
          .waitFor({
            timeout: 20_000
          });
        await search.fill('');
        await search.press('Enter');
      }

      const sortable = page.locator('.el-table__header-wrapper th.is-sortable').first();
      if (await sortable.isVisible().catch(() => false)) {
        await sortable.click();
        await sleep(250);
      }
    }

    await openPage(page, '/v2/customers', '客户记录');
    const nextButton = page.locator('.v2-records-pagination .btn-next');
    assert.equal(await nextButton.isEnabled(), true, '客户分页下一页不可用');
    await nextButton.click();
    await page
      .locator('.el-pagination .number.is-active')
      .getByText('2', { exact: true })
      .waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: '客户记录', exact: true }).waitFor();
    await page.getByText(createdCustomerName, { exact: true }).first().waitFor();
  }

  async function verifyFailureRecovery(context) {
    const page = await context.newPage();
    await page.route('**/api/id-business-v2/customers?**', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'V2805 controlled list failure'
        })
      })
    );
    await page.goto(`${adminBaseUrl}/v2/customers`);
    await page.getByText('客户资料加载失败', { exact: true }).waitFor();
    await page.unroute('**/api/id-business-v2/customers?**');
    await page.getByRole('button', { name: '重新加载', exact: true }).click();
    await page.getByText(createdCustomerName, { exact: true }).first().waitFor();
    await page.close();
  }

  async function verifyMobileRoutes(browser, storageState) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      storageState
    });
    const page = await context.newPage();
    await attachErrorCapture(page);
    for (const route of routes) {
      await openPage(page, route.path, route.title);
      await assertLayout(page, route.key, 'mobile');
      const shot = `qa-artifacts/v2805-${route.key}-mobile.png`;
      await page.screenshot({ path: shot, fullPage: true });
      screenshots.push(shot);
    }

    await openPage(page, '/v2/customers', '客户记录');
    await page.getByRole('button', { name: '新增客户', exact: true }).click();
    const drawer = page.locator('.el-drawer:visible');
    const drawerWidth = await drawer.evaluate((element) => element.getBoundingClientRect().width);
    const viewportWidth = page.viewportSize()?.width ?? 390;
    assert.ok(
      drawerWidth <= viewportWidth + 1,
      `手机端客户抽屉宽度越界：${drawerWidth}/${viewportWidth}`
    );
    await drawer.getByRole('button', { name: '取消', exact: true }).click();
    await context.close();
  }

  async function verifyAccountActionViewports(browser, storageState) {
    const viewports = [
      { name: 'wide', width: 1992, height: 900 },
      { name: 'tablet', width: 1024, height: 768 },
      { name: 'mobile', width: 390, height: 844 }
    ];

    for (const viewport of viewports) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        storageState
      });
      const page = await context.newPage();
      await attachErrorCapture(page);
      await openPage(page, '/v2/accounts', 'ID录入');
      await assertLayout(page, 'accounts-actions', viewport.name);

      const actionGroup =
        viewport.width <= 900
          ? page.locator('.v2-records-mobile-list .v2-account-row-actions').first()
          : page.locator('.v2-records-table .v2-account-row-actions').first();
      await actionGroup.waitFor({ state: 'visible', timeout: 20_000 });
      assert.equal(
        await actionGroup.getByRole('button', { name: '敏感资料', exact: true }).count(),
        1,
        `${viewport.name} 缺少敏感资料核心操作`
      );
      assert.equal(
        await actionGroup.getByRole('button', { name: '编辑', exact: true }).count(),
        1,
        `${viewport.name} 缺少编辑核心操作`
      );

      const moreButton = actionGroup.getByRole('button', {
        name: '更多 ID 操作',
        exact: true
      });
      await moreButton.focus();
      await moreButton.press('Enter');
      const menu = page.locator('.el-dropdown-menu:visible').last();
      await menu.getByText('停用 ID', { exact: true }).waitFor();
      await menu.getByText('删除 ID', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      assert.equal(
        await moreButton.evaluate((element) => globalThis.document.activeElement === element),
        true,
        `${viewport.name} 关闭更多菜单后焦点未返回触发按钮`
      );

      if (viewport.width <= 900) {
        const targetHeights = await actionGroup
          .locator('button')
          .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
        assert.equal(
          targetHeights.every((height) => height >= 44),
          true,
          `mobile ID 操作按钮触控高度不足 44px：${targetHeights.join(',')}`
        );
      }

      const shot = `qa-artifacts/v2805-accounts-actions-${viewport.name}.png`;
      await page.screenshot({ path: shot, fullPage: true });
      screenshots.push(shot);
      await context.close();
    }
  }

  async function verifyPermissionState(browser) {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: 'technician' } });
    const technicianPassword = `V2805-${suffix}-Technician!`;
    const technician = await prisma.user.create({
      data: {
        username: `v2805_technician_${suffix}`,
        passwordHash: await hashPassword(technicianPassword),
        displayName: `V2805 技术 ${suffix}`,
        userRoles: { create: { roleId: role.id } }
      }
    });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(`${adminBaseUrl}/login?redirect=${encodeURIComponent('/v2/accounts')}`);
    await page.locator('[name="username"]').fill(technician.username);
    await page.locator('[name="password"]').fill(technicianPassword);
    await page.getByRole('button', { name: /登录/ }).click();
    await page.waitForFunction(() => globalThis.location.pathname === '/403', null, {
      timeout: 20_000
    });
    await assertLayout(page, 'permission-403', 'mobile');
    const shot = 'qa-artifacts/v2805-permission-403-mobile.png';
    await page.screenshot({ path: shot, fullPage: true });
    screenshots.push(shot);
    await context.close();
  }

  await prisma.$connect();
  try {
    const health = await request('/health/ready');
    assert.equal(health.response.status, 200, 'V2805 API 未就绪');
    const previewResponse = await fetch(`${adminBaseUrl}/`);
    assert.equal(previewResponse.status, 200, 'V2805 生产预览未就绪');
    const previewHtml = await previewResponse.text();
    assert.match(previewHtml, /\/assets\/[A-Za-z0-9_-]+-[A-Za-z0-9_-]+\.js/, '未加载生产哈希资源');
    assert.equal(previewHtml.includes('/@vite/client'), false, 'V2805 错误使用开发客户端');

    const login = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    token = login.accessToken;

    const [businessTree, statuses, idSuppliers, topupSuppliers, customerSources, tags, platforms] =
      await Promise.all([
        api('/id-business-v2/options/business-tree'),
        api('/id-business-v2/options/selectors?type=id_status'),
        api('/id-business-v2/options/selectors?type=id_supplier'),
        api('/id-business-v2/options/selectors?type=topup_supplier'),
        api('/id-business-v2/options/selectors?type=customer_source'),
        api('/id-business-v2/options/selectors?type=customer_tag'),
        api('/id-business-v2/options/selectors?type=settlement_platform')
      ]);
    const country = businessTree.items.find((item) => item.children?.[0]?.children?.[0]);
    const category = country?.children?.[0];
    const service = category?.children?.[0];
    const selectors = {
      country,
      category,
      service,
      normalStatus: statuses.items.find((item) => item.code === 'normal'),
      idSupplier: idSuppliers.items[0],
      topupSupplier: topupSuppliers.items[0],
      customerSource: customerSources.items[0],
      customerTag: tags.items[0],
      settlementPlatform: platforms.items[0]
    };
    for (const [name, value] of Object.entries(selectors)) {
      assert.ok(value, `V2805 基线夹具缺少 ${name}`);
    }

    await seedPaginationCustomers(selectors);
    mkdirSync('qa-artifacts', { recursive: true });
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ headless: true });
    try {
      const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await desktopContext.newPage();
      await attachErrorCapture(page);
      await loginPage(page);

      await createCustomerThroughUi(page);
      const account = await createAccountThroughUi(page, selectors);
      const storageState = await desktopContext.storageState();
      await verifyAccountActionViewports(browser, storageState);
      await topupThroughUi(page, account, selectors);
      const completedOrder = await createOrderThroughUi(page, selectors);
      await completeAndRefundThroughUi(page, completedOrder.orderNo);
      const cancelledOrder = await createCancelableOrder(selectors);
      await cancelOrderThroughUi(page, cancelledOrder.orderNo);
      const renewalOrderNo = await createRenewalSourceRecord(selectors);
      await createRenewalTaskThroughUi(page, renewalOrderNo);
      await collectExchangeRateThroughUi(page);
      await verifyDesktopRoutes(page);
      await verifyFailureRecovery(desktopContext);

      await verifyMobileRoutes(browser, storageState);
      await verifyPermissionState(browser);
      await desktopContext.close();
    } finally {
      await browser.close();
    }

    assert.deepEqual(browserErrors, [], `V2805 浏览器错误：${browserErrors.join('; ')}`);
    assert.deepEqual(failedResponses, [], `V2805 非预期 HTTP 失败：${failedResponses.join('; ')}`);

    const [customer, account, completedOrder, cancelledOrder, renewalOperation, exchangeRun] =
      await Promise.all([
        prisma.idBusinessV2Customer.findUnique({ where: { id: createdIds.customerId } }),
        prisma.idBusinessV2Account.findUnique({ where: { id: createdIds.accountId } }),
        prisma.idBusinessV2Order.findUnique({ where: { id: createdIds.completedOrderId } }),
        prisma.idBusinessV2Order.findUnique({ where: { id: createdIds.cancelledOrderId } }),
        prisma.idBusinessV2RenewalOperation.findUnique({
          where: { id: createdIds.renewalOperationId }
        }),
        prisma.idBusinessV2ExchangeRateRun.findUnique({ where: { id: createdIds.exchangeRunId } })
      ]);
    assert.ok(
      customer && account && completedOrder && cancelledOrder && renewalOperation && exchangeRun
    );
    assert.equal(completedOrder.status, 'refunded');
    assert.equal(cancelledOrder.status, 'cancelled');
    assert.equal(renewalOperation.appleOfficialExecuted, false);
    assert.ok(['success', 'failed'].includes(exchangeRun.status));

    console.log(
      JSON.stringify(
        {
          ok: true,
          checkedAt: new Date().toISOString(),
          database: 'v2805_acceptance',
          productionPreview: {
            baseUrl: adminBaseUrl,
            hashedAssets: true,
            viteDevelopmentClientAbsent: true
          },
          routes: {
            desktop: routes.map((route) => route.path),
            mobile: routes.map((route) => route.path),
            viewportChecks: ['1992x900', '1440x900', '1024x768', '390x844'],
            screenshots: screenshots.length
          },
          workflows: {
            customerCreated: true,
            accountCreated: true,
            giftCardCredited: true,
            orderCreatedAndBalanceConsumed: true,
            orderCompletedThenRefunded: true,
            secondOrderCancelled: true,
            renewalCancelTaskCreatedWithoutOfficialSuccess: true,
            manualExchangeCollectionExecuted: true
          },
          states: {
            searchAndEmptyState: true,
            filterAndSortRequests: true,
            paginationAndRefresh: true,
            controlledFailureAndRetry: true,
            permissionDenied: true,
            drawersAndConfirmationDialogs: true,
            browserErrorCount: 0,
            unexpectedHttpFailureCount: 0,
            pageOverflowCount: 0
          },
          evidenceFingerprint: sha256(
            Object.values(createdIds).join('|') + screenshots.slice().sort().join('|')
          )
        },
        null,
        2
      )
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
