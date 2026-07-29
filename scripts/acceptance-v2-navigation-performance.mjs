#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const ADMIN_BASE_URL = String(
  process.env.V2_PERF_ADMIN_BASE_URL ?? 'http://127.0.0.1:5374'
).replace(/\/$/, '');
const HTTP_TIMEOUT_MS = 30_000;
const RESOURCE_DELAY_MS = Number(process.env.V2_PERF_RESOURCE_DELAY_MS ?? 400);
const API_DELAY_MS = Number(process.env.V2_PERF_API_DELAY_MS ?? 600);
const ALLOW_REMOTE_PREVIEW = process.env.V2_PERF_ALLOW_REMOTE === 'true';
const REPORT_METRICS = process.env.V2_PERF_REPORT_METRICS === 'true';
const navigationMetrics = [];
const ALL_V2_PATHS = [
  '/v2/workbench/renewals',
  '/v2/workbench/order-entry',
  '/v2/workbench/topups',
  '/v2/accounts',
  '/v2/orders',
  '/v2/customers',
  '/v2/records/topups',
  '/v2/records/activations',
  '/v2/exchange-rates',
  '/v2/options'
];
const rootDir = new URL('..', import.meta.url);

loadEnvFile(new URL('.env', rootDir));
loadEnvFile(new URL('apps/api/.env', rootDir));

checkSourceContracts();
checkBuildBudgets();
await checkBrowserRuntime();

console.log(
  '[V2 navigation performance] PASSED: 同步外壳、路由反馈、回访缓存、失败保留、状态连续性、桌面与移动端均符合验收要求'
);

function loadEnvFile(fileUrl) {
  try {
    for (const line of readFileSync(fileUrl, 'utf8').split(/\r?\n/)) {
      const normalized = line.trim();
      if (!normalized || normalized.startsWith('#')) continue;
      const separator = normalized.indexOf('=');
      if (separator < 0) continue;
      process.env[normalized.slice(0, separator)] ??= normalized.slice(separator + 1);
    }
  } catch {
    // Missing credentials are reported before browser login.
  }
}

function checkSourceContracts() {
  const html = read('apps/admin/v2.html');
  const entry = read('apps/admin/src/v2-main.ts');
  const layout = read('apps/admin/src/v2/layouts/V2AdminLayout.vue');
  const routes = read('apps/admin/src/v2/router/routes.ts');
  const query = read('apps/admin/src/v2/composables/useV2Query.ts');
  const pageState = read('apps/admin/src/v2/components/V2PageState.vue');
  const asyncRegion = read('apps/admin/src/v2/components/V2AsyncRegion.vue');
  const optionsApi = read('apps/admin/src/v2/api/options.ts');
  const optionsView = read('apps/admin/src/v2/features/options/V2OptionsView.vue');

  assert.match(html, /class="v2-boot"/, 'V2 HTML 缺少同步启动外壳');
  assert.doesNotMatch(entry, /element-plus\/dist\/index\.css/, 'V2 仍在加载 Element Plus 全量 CSS');
  assert.doesNotMatch(entry, /\.\/styles\/main\.css/, 'V2 仍在加载旧后台 main.css');
  assert.match(layout, /@pointerenter="prefetchNavigationItem/, '导航缺少悬停预取');
  assert.match(layout, /:aria-busy="isRoutePending"/, '内容区缺少 aria-busy');
  assert.match(layout, /<KeepAlive :max="V2_PAGE_CACHE_LIMIT">/, '十页 KeepAlive 缺失');
  assert.doesNotMatch(layout, /<Transition\s+name="v2-route"/, '整页交叉动画仍然存在');
  assert.match(routes, /export async function prefetchV2Route/, '路由预取注册表缺失');
  assert.match(query, /critical: 15_000/, 'critical 新鲜期不是 15 秒');
  assert.match(query, /operational: 60_000/, 'operational 新鲜期不是 60 秒');
  assert.match(query, /reference: 5 \* 60_000/, 'reference 新鲜期不是 5 分钟');
  assert.match(query, /live: 30_000/, 'live 新鲜期不是 30 秒');
  assert.match(query, /entry\.inFlight/, '同查询请求去重缺失');
  assert.match(query, /export function primeV2Query/, '查询缓存缺少 bootstrap 预填能力');
  assert.match(query, /export function useV2ModuleRefresh/, 'V2 页面缺少模块级统一刷新入口');
  assert.match(asyncRegion, /REFRESH_FEEDBACK_DELAY_MS = 120/, '统一区域反馈延迟不是 120ms');
  assert.match(asyncRegion, /showRefreshOverlay/, '统一区域缺少保留内容的刷新反馈');
  assert.match(optionsApi, /listsByType/, '选项 bootstrap 没有预填九类列表缓存');
  assert.match(optionsApi, /force:\s*options\.force/, '选项列表缺少强制刷新能力');
  assert.match(optionsView, /:key="renderedType"/, '选项表格仍在请求完成前按选择类型重建');
  assert.match(optionsView, /V2AsyncRegion/, '选项切换没有使用统一异步区域');
  assert.doesNotMatch(pageState, /<el-skeleton/, '页面首个骨架仍依赖异步 Element 组件');

  const viewFiles = readdirSync(new URL('apps/admin/src/v2/views', rootDir)).filter((file) =>
    file.endsWith('.vue')
  );
  for (const file of viewFiles) {
    const source = read(`apps/admin/src/v2/views/${file}`);
    assert.doesNotMatch(
      source,
      /import\s+\{[^}]*El(?:Message|MessageBox)[^}]*\}\s+from\s+['"]element-plus['"]/s,
      `${file} 仍有 Element Plus 桶式运行时导入`
    );
    assert.doesNotMatch(
      source,
      /onActivated\s*\(\s*(?:load|startPolling\s*\(\s*\)\s*;?\s*void\s+load)/,
      `${file} 仍在激活时无条件整页加载`
    );
  }
}

function checkBuildBudgets() {
  const distDir = new URL('apps/admin/dist-v2/', rootDir);
  const indexPath = new URL('index.html', distDir);
  assert.ok(existsSync(indexPath), '缺少 V2 构建产物，请先运行 build:v2');
  const html = readFileSync(indexPath, 'utf8');
  const linkedAssets = [
    ...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+\.(?:js|css))"/g)
  ].map((match) => match[1]);

  const cssAssets = linkedAssets.filter((asset) => asset.endsWith('.css'));
  const jsAssets = linkedAssets.filter((asset) => asset.endsWith('.js'));
  const cssGzip = sumGzip(distDir, cssAssets);
  const initialJsGzip = sumGzip(distDir, jsAssets);

  assert.ok(cssGzip <= 45 * 1024, `初始 CSS ${formatKb(cssGzip)} gzip，超过 45KB`);
  assert.ok(
    initialJsGzip <= 120 * 1024,
    `初始 JS/modulepreload ${formatKb(initialJsGzip)} gzip，超过 120KB`
  );

  const pageChunks = readdirSync(new URL('assets/', distDir)).filter((file) =>
    /^V2.+View-.+\.js$/.test(file)
  );
  for (const file of pageChunks) {
    const size = gzipSync(readFileSync(new URL(`assets/${file}`, distDir))).byteLength;
    assert.ok(size <= 25 * 1024, `${file} 为 ${formatKb(size)} gzip，超过 25KB`);
  }
  console.log(
    `[PASS] bundle budgets: CSS=${formatKb(cssGzip)}, initial JS=${formatKb(initialJsGzip)}, page chunks=${pageChunks.length}`
  );
}

async function checkBrowserRuntime() {
  const username = process.env.V2_PERF_USERNAME ?? process.env.SEED_ADMIN_USERNAME;
  const password = process.env.V2_PERF_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD;
  assert.ok(username && password, '缺少 V2_PERF_USERNAME/V2_PERF_PASSWORD 或 seed 管理员账号');
  assert.ok(
    ALLOW_REMOTE_PREVIEW ||
      ['localhost', '127.0.0.1', '::1'].includes(new URL(ADMIN_BASE_URL).hostname),
    '远程预览验收必须显式设置 V2_PERF_ALLOW_REMOTE=true'
  );

  const health = await fetch(`${ADMIN_BASE_URL}/login`, {
    signal: AbortSignal.timeout(5_000)
  }).catch(() => null);
  assert.ok(health?.ok, `本地 V2 管理端不可用：${ADMIN_BASE_URL}`);

  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await desktop.newPage();
    const errors = [];
    let allowExpected503 = false;
    page.on('pageerror', (error) => errors.push(`pageerror:${error.message}`));
    page.on('console', (message) => {
      if (
        message.type() === 'error' &&
        !(allowExpected503 && message.text().includes('503 (Service Unavailable)'))
      ) {
        errors.push(`console:${message.text()}`);
      }
    });

    await page.route('**/assets/*.js', async (route) => {
      await delay(RESOURCE_DELAY_MS);
      await route.continue();
    });
    await page.route('**/api/id-business-v2/**', async (route) => {
      await delay(API_DELAY_MS);
      await route.continue();
    });

    const committed = await page.goto(`${ADMIN_BASE_URL}/login`, { waitUntil: 'commit' });
    assert.ok(committed, '登录页导航没有响应');
    await page.locator('.v2-boot').waitFor({ state: 'visible', timeout: 2_000 });
    await page.waitForLoadState('domcontentloaded');
    await page.locator('[name="username"]').fill(username);
    await page.locator('[name="password"]').fill(password);
    await page.getByRole('button', { name: '登录新版后台', exact: true }).click();
    await page.waitForURL('**/v2/**', { timeout: HTTP_TIMEOUT_MS });
    await waitForPageReady(page);

    const orderRequests = [];
    const optionRequests = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (
        request.method() === 'GET' &&
        (url.pathname.endsWith('/api/id-business-v2/orders') ||
          url.pathname.endsWith('/api/id-business-v2/orders/bootstrap'))
      ) {
        orderRequests.push(url.href);
      }
      if (
        request.method() === 'GET' &&
        (url.pathname.endsWith('/api/id-business-v2/options') ||
          url.pathname.endsWith('/api/id-business-v2/options/bootstrap'))
      ) {
        optionRequests.push(url.pathname);
      }
    });

    const firstNavigation = await navigateAndMeasure(page, '/v2/orders');
    assert.ok(firstNavigation.feedbackMs <= 100, `点击反馈耗时 ${firstNavigation.feedbackMs}ms`);
    assert.equal(firstNavigation.blankFrames, 0, '订单首次切换出现空白帧');
    assert.ok(firstNavigation.maxVisibleRoots <= 1, '订单切换期间旧、新页面同时可见');
    await page.locator('input[placeholder="订单号、客户、平台订单号、账号"]').fill('保留条件');
    const requestsAfterFirstVisit = orderRequests.length;

    await navigateAndMeasure(page, '/v2/customers');
    await navigateAndMeasure(page, '/v2/orders');
    assert.equal(orderRequests.length, requestsAfterFirstVisit, '新鲜期内回访订单页仍重复请求');
    assert.equal(
      await page.locator('input[placeholder="订单号、客户、平台订单号、账号"]').inputValue(),
      '保留条件',
      '订单筛选条件在切页后丢失'
    );
    assert.equal(
      await page.locator('.v2-page-state--loading').count(),
      0,
      '已访问页面回访仍显示整页骨架'
    );

    allowExpected503 = true;
    await page.route('**/api/id-business-v2/orders?**', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'performance acceptance failure' })
      })
    );
    await page
      .getByRole('region', { name: '订单筛选' })
      .getByLabel('刷新', { exact: true })
      .click();
    await page.waitForTimeout(API_DELAY_MS + 250);
    assert.equal(
      await page.locator('.v2-page-state--error').count(),
      0,
      '后台刷新失败清空了已有页面'
    );
    await page.unroute('**/api/id-business-v2/orders?**');
    await page.waitForTimeout(250);
    allowExpected503 = false;

    await navigateAndMeasure(page, '/v2/workbench/order-entry');
    const draftInput = page.locator('input[placeholder="选填"]').first();
    await draftInput.fill('draft-kept-in-memory');
    await navigateAndMeasure(page, '/v2/customers');
    await navigateAndMeasure(page, '/v2/workbench/order-entry');
    assert.equal(await draftInput.inputValue(), 'draft-kept-in-memory', '订单未提交草稿切页后丢失');

    await navigateAndMeasure(page, '/v2/options');
    assert.equal(
      optionRequests.filter((path) => path.endsWith('/options/bootstrap')).length,
      1,
      '选项设置首次进入没有只请求一次 bootstrap'
    );
    const optionListRequestsBeforeSwitch = optionRequests.filter((path) =>
      path.endsWith('/options')
    ).length;
    await verifyCachedOptionTypeSwitch(page, '国家', ['默认货币']);
    await verifyCachedOptionTypeSwitch(page, '开通业务', ['上级国家', '业务金额']);
    await verifyCachedOptionTypeSwitch(page, '结算平台', ['固定手续费', '百分比手续费']);
    await verifyCachedOptionTypeSwitch(page, 'ID状态', []);
    assert.equal(
      optionRequests.filter((path) => path.endsWith('/options')).length,
      optionListRequestsBeforeSwitch,
      '预热后的选项类型切换仍请求普通列表接口'
    );

    const refreshResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'GET' &&
        url.pathname.endsWith('/api/id-business-v2/options')
      );
    });
    await page.getByLabel('刷新', { exact: true }).click();
    await refreshResponse;
    assert.equal(
      optionRequests.filter((path) => path.endsWith('/options')).length,
      optionListRequestsBeforeSwitch + 1,
      '手动刷新没有只请求当前选项类型一次'
    );

    await page.getByText('国家', { exact: true }).first().click();
    await page.getByText('开通业务', { exact: true }).first().click();
    await page.getByText('ID状态', { exact: true }).first().click();
    await page.waitForFunction(
      () =>
        document.querySelector('.v2-options-type-strip .is-active')?.textContent?.trim() ===
          'ID状态' &&
        document.querySelector('.v2-options-table')?.getAttribute('aria-busy') !== 'true'
    );
    assert.equal(
      await page.getByRole('columnheader', { name: '默认货币', exact: true }).count(),
      0,
      '快速连续切换后仍残留国家列'
    );
    assert.equal(
      await page.getByRole('columnheader', { name: '业务金额', exact: true }).count(),
      0,
      '快速连续切换后仍残留开通业务列'
    );
    assert.equal(
      optionRequests.filter((path) => path.endsWith('/options')).length,
      optionListRequestsBeforeSwitch + 1,
      '快速连续切换错误触发了普通列表请求'
    );

    for (const path of ALL_V2_PATHS) {
      const result = await navigateAndMeasure(page, path);
      assert.ok(result.feedbackMs <= 100, `${path} 点击反馈耗时 ${result.feedbackMs}ms`);
      assert.ok(result.readyMs <= 1_800, `${path} 首屏就绪耗时 ${result.readyMs}ms`);
      assert.equal(result.blankFrames, 0, `${path} 切换出现空白帧`);
      assert.ok(result.maxVisibleRoots <= 1, `${path} 切换期间旧、新页面同时可见`);
      assert.equal(
        await page.locator('.v2-page-state--loading').count(),
        0,
        `${path} 页面仍停留在加载状态`
      );
      assert.equal(
        await page.locator('.v2-page-state--error, .v2-route-error').count(),
        0,
        `${path} 页面出现错误状态`
      );
    }

    assert.deepEqual(errors, [], `浏览器运行错误：${errors.join('; ')}`);

    const storageState = await desktop.storageState();
    await desktop.close();
    await verifyMobile(browser, storageState);
  } finally {
    await browser.close();
  }
}

async function verifyCachedOptionTypeSwitch(page, label, expectedColumns) {
  const monitor = page.evaluate(async (targetLabel) => {
    const startedAt = Date.now();
    let feedbackMs = Number.POSITIVE_INFINITY;
    let blankFrames = 0;
    while (Date.now() - startedAt < 1_000) {
      const activeLabel = document
        .querySelector('.v2-options-type-strip .is-active')
        ?.textContent?.trim();
      const list = document.querySelector('.v2-options-list');
      const hasStructure = Boolean(
        list?.querySelector(
          '.v2-options-table, .v2-options-mobile-list, .v2-options-empty, .v2-async-region'
        )
      );
      if (activeLabel === targetLabel && feedbackMs === Number.POSITIVE_INFINITY) {
        feedbackMs = Date.now() - startedAt;
      }
      if (!hasStructure) blankFrames += 1;
      if (
        activeLabel === targetLabel &&
        document.querySelector('.v2-options-table')?.getAttribute('aria-busy') !== 'true'
      ) {
        return {
          feedbackMs,
          settledMs: Date.now() - startedAt,
          blankFrames
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return {
      feedbackMs,
      settledMs: Date.now() - startedAt,
      blankFrames
    };
  }, label);
  await page.getByText(label, { exact: true }).first().click();
  const result = await monitor;
  assert.ok(result.feedbackMs <= 100, `${label} 选项反馈耗时 ${result.feedbackMs}ms`);
  assert.ok(result.settledMs <= 250, `${label} 缓存切换耗时 ${result.settledMs}ms`);
  assert.equal(result.blankFrames, 0, `${label} 切换出现空白列表`);
  assert.equal(
    await page.locator('.v2-options-page .v2-async-region__overlay').count(),
    0,
    `${label} 缓存切换错误显示了延迟加载层`
  );
  for (const column of expectedColumns) {
    assert.equal(
      await page.getByRole('columnheader', { name: column, exact: true }).count(),
      1,
      `${label} 切换后缺少${column}列`
    );
  }
}

async function verifyMobile(browser, storageState) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    storageState,
    reducedMotion: 'reduce'
  });
  const page = await context.newPage();
  await page.route('**/api/id-business-v2/**', async (route) => {
    await delay(API_DELAY_MS);
    await route.continue();
  });
  await page.goto(`${ADMIN_BASE_URL}/v2/workbench/renewals`, { waitUntil: 'domcontentloaded' });
  await waitForPageReady(page);
  await page.getByTitle('打开导航').click();
  await page.locator('.v2-sidebar.is-mobile-open').waitFor({ state: 'visible' });
  const result = await navigateAndMeasure(page, '/v2/orders');
  assert.equal(result.blankFrames, 0, '移动端切换出现空白帧');
  assert.ok(result.maxVisibleRoots <= 1, '移动端切换期间旧、新页面同时可见');
  assert.equal(await page.locator('.v2-sidebar.is-mobile-open').count(), 0, '移动端导航未立即关闭');
  assert.equal(await page.locator('[aria-busy="true"] .v2-route-skeleton').count(), 0);
  await context.close();
}

async function navigateAndMeasure(page, path) {
  const link = page.locator(`a[href="${path}"]`).first();
  await link.waitFor({ state: 'attached', timeout: HTTP_TIMEOUT_MS });
  if (!(await link.isVisible())) {
    const navigationSection = link.locator('xpath=ancestor::section[1]');
    await navigationSection.locator('.v2-navigation__parent').click();
    await link.waitFor({ state: 'visible', timeout: HTTP_TIMEOUT_MS });
  }
  const startedAt = Date.now();
  await link.click({ noWaitAfter: true });

  let feedbackMs = Number.POSITIVE_INFINITY;
  let blankFrames = 0;
  let maxVisibleRoots = 0;
  while (Date.now() - startedAt < HTTP_TIMEOUT_MS) {
    let snapshot;
    try {
      snapshot = await page.evaluate((targetPath) => {
        const main = document.querySelector('#v2-main');
        const inner = main?.querySelector('.v2-content__inner');
        const progress = document.querySelector('.v2-route-progress.is-active');
        const title = document.querySelector('.v2-topbar__identity h1');
        const ready = location.pathname === targetPath && Boolean(title?.textContent?.trim());
        const hasStructure =
          Boolean(document.querySelector('.v2-boot')) ||
          Boolean(
            main?.querySelector(
              '.v2-async-region, .v2-route-skeleton, .v2-page-state, .v2-table-shell, .v2-records-list, .v2-form-shell'
            )
          );
        const visibleRoots = inner
          ? [...inner.children].filter((element) => {
              if (element.classList.contains('v2-route-error')) return false;
              const style = getComputedStyle(element);
              const rect = element.getBoundingClientRect();
              return (
                style.display !== 'none' &&
                style.visibility !== 'hidden' &&
                Number(style.opacity || 1) > 0 &&
                rect.width > 0 &&
                rect.height > 0
              );
            }).length
          : 0;
        return { progress: Boolean(progress), ready, hasStructure, visibleRoots };
      }, path);
    } catch (error) {
      if (!String(error).includes('Execution context was destroyed')) throw error;
      await page.waitForTimeout(20);
      continue;
    }
    if (feedbackMs === Number.POSITIVE_INFINITY && (snapshot.progress || snapshot.ready)) {
      feedbackMs = Date.now() - startedAt;
    }
    if (!snapshot.hasStructure) blankFrames += 1;
    maxVisibleRoots = Math.max(maxVisibleRoots, snapshot.visibleRoots);
    if (snapshot.ready) break;
    await page.waitForTimeout(20);
  }
  await page.waitForURL((url) => url.pathname === path, { timeout: HTTP_TIMEOUT_MS });
  await waitForPageReady(page);
  const result = {
    path,
    feedbackMs,
    readyMs: Date.now() - startedAt,
    blankFrames,
    maxVisibleRoots
  };
  navigationMetrics.push(result);
  if (REPORT_METRICS) console.log(`[V2 navigation metric] ${JSON.stringify(result)}`);
  return result;
}

async function waitForPageReady(page) {
  await page.locator('#v2-main').waitFor({ state: 'visible', timeout: HTTP_TIMEOUT_MS });
  await page
    .locator('.v2-topbar__identity h1')
    .waitFor({ state: 'visible', timeout: HTTP_TIMEOUT_MS });
  await page.waitForFunction(
    () => document.querySelectorAll('#v2-main .v2-page-state--loading').length === 0,
    undefined,
    { timeout: HTTP_TIMEOUT_MS }
  );
}

function sumGzip(distDir, assets) {
  return [...new Set(assets)].reduce((total, asset) => {
    const normalized = asset.replace(/^\//, '');
    return total + gzipSync(readFileSync(new URL(normalized, distDir))).byteLength;
  }, 0);
}

function read(relativePath) {
  return readFileSync(new URL(relativePath, rootDir), 'utf8');
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)}KB`;
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
