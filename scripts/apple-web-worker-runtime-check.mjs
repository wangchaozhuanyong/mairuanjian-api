#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { constants as fsConstants, existsSync, readFileSync } from 'node:fs';
import { access, mkdir, rm, writeFile } from 'node:fs/promises';
import path, { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];

function readText(pathname) {
  return readFileSync(pathname, 'utf8');
}

function parseEnvFile(pathname) {
  if (!existsSync(pathname)) return new Map();
  const values = new Map();
  for (const rawLine of readText(pathname).split(/\r?\n/)) {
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

function loadEnvFile(pathname, { overrideLoaded = false } = {}) {
  const values = parseEnvFile(pathname);
  let appliedCount = 0;
  let preservedInheritedCount = 0;
  for (const [key, value] of values.entries()) {
    if (process.env[key] === undefined || (overrideLoaded && !inheritedEnvKeys.has(key))) {
      process.env[key] = value;
      appliedCount += 1;
    } else if (overrideLoaded && inheritedEnvKeys.has(key)) {
      preservedInheritedCount += 1;
    }
  }
  envLoadReports.push({
    path: pathname,
    exists: existsSync(pathname),
    keyCount: values.size,
    appliedCount,
    preservedInheritedCount
  });
}

loadEnvFile('.env');
loadEnvFile('.env.production', { overrideLoaded: true });

const args = new Set(process.argv.slice(2));
const strict = args.has('--strict') || process.env.APPLE_WEB_CHECK_STRICT === 'true';
const checkAppleLoginPage =
  strict ||
  args.has('--apple-login-page') ||
  process.env.APPLE_WEB_CHECK_APPLE_LOGIN_PAGE_PROBE === 'true';
const skipIpCheck = args.has('--no-ip-check');
const defaultIpCheckUrls = [
  'https://ipapi.co/json/',
  'https://ipwho.is/',
  'https://api.country.is/'
];
const ipCheckUrls = Array.from(
  new Set(
    [process.env.APPLE_WEB_CHECK_IP_CHECK_URL, ...defaultIpCheckUrls].filter(
      (value) => typeof value === 'string' && value.trim()
    )
  )
);
const proxyServer = normalizeString(process.env.APPLE_WEB_CHECK_PROXY_SERVER);
const singBoxApiUrl = normalizeString(process.env.APPLE_WEB_CHECK_SING_BOX_API_URL);
const singBoxApiSecret = normalizeString(process.env.APPLE_WEB_CHECK_SING_BOX_API_SECRET);
const singBoxSelector =
  normalizeString(process.env.APPLE_WEB_CHECK_SING_BOX_SELECTOR) ?? 'apple-web';
const expectedCountry = normalizeCountry(process.env.APPLE_WEB_CHECK_EXPECTED_COUNTRY);
const gatewayRegions = parseCountryList(process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS);
const timeoutMs = getPositiveNumber(process.env.APPLE_WEB_CHECK_TIMEOUT_MS, 45000);
const sessionDir =
  normalizeString(process.env.APPLE_WEB_CHECK_SESSION_DIR) ?? '.runtime/apple-web-sessions';
const appleSignInUrl =
  normalizeString(process.env.APPLE_WEB_CHECK_SIGN_IN_URL) ?? 'https://account.apple.com/sign-in';
const headless = process.env.APPLE_WEB_CHECK_HEADLESS !== 'false';
const dedicatedWorkerEnabled = process.env.APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED === 'true';
const processRole = process.env.APPLE_WEB_CHECK_PROCESS_ROLE || 'api';
const currentProcessConsumesTasks = process.env.APPLE_WEB_CHECK_WORKER_ENABLED !== 'false';
const workerConsumerConfigured =
  currentProcessConsumesTasks || (dedicatedWorkerEnabled && processRole !== 'dedicated_worker');
const workerConsumerConflict =
  (dedicatedWorkerEnabled && currentProcessConsumesTasks && processRole !== 'dedicated_worker') ||
  (processRole === 'dedicated_worker' && !currentProcessConsumesTasks);
const managedExitConfigured = Boolean(proxyServer || singBoxApiUrl);
const workerConfigFingerprint = getAppleWebWorkerConfigFingerprint();
const checks = [];

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function normalizeCountry(value) {
  return typeof value === 'string' && value.trim() ? value.trim().toUpperCase() : null;
}

function parseCountryList(value) {
  return Array.from(
    new Set(
      (value ?? '')
        .split(',')
        .map((item) => normalizeCountry(item))
        .filter(Boolean)
    )
  ).sort();
}

function getPositiveNumber(value, fallback) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) && numberValue >= 10000 ? Math.floor(numberValue) : fallback;
}

function hashText(value) {
  return createHash('sha256').update(value).digest('hex');
}

function getAppleWebWorkerConfigFingerprint() {
  return `sha256:${hashText(JSON.stringify(getAppleWebWorkerConfigFingerprintSource()))}`;
}

function getAppleWebWorkerConfigFingerprintSource() {
  return {
    adapterVersion: normalizeString(process.env.APPLE_WEB_CHECK_ADAPTER_VERSION) ?? 'apple-web-v1',
    headless,
    timeoutMs,
    sessionDir,
    proxyServerHash: proxyServer ? hashText(proxyServer) : null,
    singBoxApiUrlHash: singBoxApiUrl ? hashText(singBoxApiUrl) : null,
    singBoxApiSecretHash: singBoxApiSecret ? hashText(singBoxApiSecret) : null,
    singBoxSelector,
    ipCheckUrls,
    fallbackGatewayRegions: gatewayRegions
  };
}

function readCountry(data) {
  return (
    normalizeCountry(data?.country_code) ||
    normalizeCountry(data?.countryCode) ||
    normalizeCountry(data?.country)
  );
}

function parseJsonObject(text) {
  try {
    const data = JSON.parse(text);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function maskUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username) url.username = '***';
    if (url.password) url.password = '***';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return '[invalid-url]';
  }
}

function isAppleOfficialHttpsUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' && (hostname === 'apple.com' || hostname.endsWith('.apple.com'))
    );
  } catch {
    return false;
  }
}

function addCheck(key, label, status, message, details = {}) {
  checks.push({ key, label, ...details, status, message });
}

function nextActions(...actions) {
  return actions.filter((item) => typeof item === 'string' && item.trim());
}

function getWorstStatus() {
  if (checks.some((check) => check.status === 'error')) return 'error';
  if (checks.some((check) => check.status === 'warning')) return 'warning';
  return 'normal';
}

async function assertWritableDirectory(dir) {
  await mkdir(dir, { recursive: true });
  await access(dir, fsConstants.W_OK);
  const probePath = path.join(dir, `.write-check-${randomUUID()}`);
  await writeFile(probePath, 'ok', { flag: 'wx' });
  await rm(probePath, { force: true });
}

async function loadChromium() {
  try {
    const { chromium } = await import('playwright');
    addCheck('playwright_package', 'Playwright 包', 'normal', 'Playwright 包可加载');
    return chromium;
  } catch (error) {
    addCheck(
      'playwright_package',
      'Playwright 包',
      'error',
      error instanceof Error ? error.message : 'Playwright 包不可加载',
      {
        nextActions: nextActions(
          '在 Apple Worker 运行环境安装依赖并执行 npx playwright install chromium。',
          '重新运行 npm run apple-web:runtime-check -- --strict --apple-login-page。'
        )
      }
    );
    return null;
  }
}

async function fetchWithTimeout(url, options = {}, timeout = Math.min(timeoutMs, 15000)) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function addSingBoxSidecarCheck() {
  if (!singBoxApiUrl) {
    addCheck(
      'sing_box_sidecar',
      'sing-box 控制端',
      managedExitConfigured ? 'normal' : 'warning',
      proxyServer
        ? '未配置 sing-box 控制端；将使用 Playwright proxy server 作为 Apple 出口'
        : '未配置 APPLE_WEB_CHECK_SING_BOX_API_URL；无法由 Worker 选择节点',
      managedExitConfigured
        ? {}
        : {
            nextActions: nextActions(
              '配置 APPLE_WEB_CHECK_SING_BOX_API_URL 和 APPLE_WEB_CHECK_SING_BOX_SELECTOR，或改用 APPLE_WEB_CHECK_PROXY_SERVER。',
              '如果已经生成 sing-box 配置文件，仍需要启动 sidecar 并暴露 Clash API 控制端。'
            )
          }
    );
    return;
  }

  let url;
  try {
    url = new URL(`/proxies/${encodeURIComponent(singBoxSelector)}`, singBoxApiUrl);
  } catch (error) {
    addCheck(
      'sing_box_sidecar',
      'sing-box 控制端',
      'error',
      error instanceof Error ? error.message : 'APPLE_WEB_CHECK_SING_BOX_API_URL 不是有效 URL',
      {
        selector: singBoxSelector,
        apiUrlMasked: maskUrl(singBoxApiUrl),
        nextActions: nextActions(
          '修正 APPLE_WEB_CHECK_SING_BOX_API_URL，例如 http://127.0.0.1:9090。',
          '重跑 npm run apple-web:runtime-check -- --strict --apple-login-page。'
        )
      }
    );
    return;
  }

  try {
    const response = await fetchWithTimeout(url, {
      method: 'GET',
      headers: {
        accept: 'application/json',
        ...(singBoxApiSecret ? { authorization: `Bearer ${singBoxApiSecret}` } : {})
      }
    });
    const httpStatus = response.status;
    if (!response.ok) {
      addCheck(
        'sing_box_sidecar',
        'sing-box 控制端',
        'error',
        `sing-box 控制端返回 HTTP ${httpStatus}`,
        {
          selector: singBoxSelector,
          httpStatus,
          apiUrlMasked: maskUrl(singBoxApiUrl),
          nextActions: nextActions(
            httpStatus === 401 || httpStatus === 403
              ? '确认 APPLE_WEB_CHECK_SING_BOX_API_SECRET 与 sidecar 控制端鉴权一致。'
              : `确认 sing-box selector=${singBoxSelector} 存在，并且 Clash API /proxies/${singBoxSelector} 可访问。`,
            '重启 sing-box sidecar 或修正 APPLE_WEB_CHECK_SING_BOX_API_URL 后重跑 runtime check。'
          )
        }
      );
      return;
    }

    addCheck(
      'sing_box_sidecar',
      'sing-box 控制端',
      'normal',
      `已连通 sing-box 控制端并读取 selector=${singBoxSelector}`,
      {
        selector: singBoxSelector,
        httpStatus,
        apiUrlMasked: maskUrl(singBoxApiUrl)
      }
    );
  } catch (error) {
    addCheck(
      'sing_box_sidecar',
      'sing-box 控制端',
      'error',
      error instanceof Error ? error.message : 'sing-box 控制端不可访问',
      {
        selector: singBoxSelector,
        apiUrlMasked: maskUrl(singBoxApiUrl),
        nextActions: nextActions(
          '确认 sing-box sidecar 已启动，并且 Apple Worker 容器能访问 APPLE_WEB_CHECK_SING_BOX_API_URL。',
          '如果当前生产使用 Playwright proxy 而不是 sing-box，请移除 APPLE_WEB_CHECK_SING_BOX_API_URL，避免 Worker 尝试切换 selector。'
        )
      }
    );
  }
}

async function detectExitCountry(page) {
  let country = null;
  let checkedUrl = null;
  let ipDetected = false;

  for (const url of ipCheckUrls) {
    const response = await page
      .goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      .catch(() => null);
    const text = response
      ? await response.text()
      : ((await page.textContent('body').catch(() => null)) ?? '{}');
    const data = parseJsonObject(text);
    country = data ? readCountry(data) : null;
    ipDetected = Boolean(data?.ip);
    checkedUrl = url;
    if (country) break;
  }

  if (!country) {
    addCheck(
      'exit_country',
      '出口 IP 国家',
      'error',
      'IP 检测接口没有返回国家代码；无法证明 Apple 官网 Worker 出口符合预期',
      {
        checkedUrl,
        nextActions: nextActions(
          '确认 Apple Worker 所在网络可以访问出口 IP 检测 URL，或配置 APPLE_WEB_CHECK_IP_CHECK_URL 为可访问的 JSON 检测接口。',
          '确认 APPLE_WEB_CHECK_PROXY_SERVER 或 APPLE_WEB_CHECK_SING_BOX_API_URL 的出口可用后重跑 runtime check。'
        )
      }
    );
    return { country: null, checkedUrl, ipDetected };
  }

  if (expectedCountry && country !== expectedCountry) {
    addCheck(
      'exit_country',
      '出口 IP 国家',
      'error',
      `出口国家不匹配：expected=${expectedCountry}, actual=${country}`,
      {
        country,
        expectedCountry,
        checkedUrl,
        ipDetected,
        nextActions: nextActions(
          `切换 Apple 出口节点到 ${expectedCountry}，或修正 APPLE_WEB_CHECK_EXPECTED_COUNTRY。`,
          '重跑 npm run apple-web:runtime-check -- --strict --apple-login-page，确认出口国家与 Apple 登录页同时通过。'
        )
      }
    );
    return { country, checkedUrl, ipDetected };
  }

  if (!expectedCountry && gatewayRegions.length > 0 && !gatewayRegions.includes(country)) {
    addCheck(
      'exit_country',
      '出口 IP 国家',
      'error',
      `出口国家 ${country} 不在 APPLE_WEB_CHECK_GATEWAY_REGIONS=${gatewayRegions.join(',')} 中`,
      {
        country,
        expectedCountry,
        checkedUrl,
        ipDetected,
        gatewayRegions,
        nextActions: nextActions(
          `切换 Apple 出口节点到 ${gatewayRegions.join(' 或 ')}，或修正 APPLE_WEB_CHECK_GATEWAY_REGIONS。`,
          '重跑 npm run apple-web:runtime-check -- --strict --apple-login-page，确认检测到的出口国家在声明列表内。'
        )
      }
    );
    return { country, checkedUrl, ipDetected };
  }

  addCheck(
    'exit_country',
    '出口 IP 国家',
    'normal',
    expectedCountry ? `出口国家匹配 ${country}` : `已检测到出口国家 ${country}`,
    { country, expectedCountry, checkedUrl, ipDetected }
  );
  return { country, checkedUrl, ipDetected };
}

async function probeAppleLoginPage(page) {
  if (!isAppleOfficialHttpsUrl(appleSignInUrl)) {
    addCheck(
      'apple_login_page',
      'Apple 登录页',
      'error',
      'APPLE_WEB_CHECK_SIGN_IN_URL 必须指向 Apple 官方 HTTPS 页面',
      {
        url: maskUrl(appleSignInUrl),
        nextActions: nextActions(
          '把 APPLE_WEB_CHECK_SIGN_IN_URL 改回 https://account.apple.com/sign-in 或其他 Apple 官方 HTTPS 登录入口。',
          '不要使用示例域名、中转页、HTTP 页面或非 Apple 域名作为 Apple 官网检测入口。'
        )
      }
    );
    return;
  }

  const response = await page
    .goto(appleSignInUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
    .catch((error) => error);

  if (response instanceof Error) {
    addCheck('apple_login_page', 'Apple 登录页', 'error', response.message, {
      url: appleSignInUrl,
      nextActions: nextActions(
        '确认 Apple Worker 出口网络可以打开 https://account.apple.com/sign-in。',
        '如使用代理或 sing-box，先修复出口节点，再重跑 npm run apple-web:runtime-check -- --strict --apple-login-page。'
      )
    });
    return;
  }

  const httpStatus = response?.status() ?? null;
  const finalUrl = page.url();
  const title = await page.title().catch(() => '');
  const bodyText = await page.textContent('body', { timeout: 3000 }).catch(() => '');
  const hasAppleSignal = /apple/i.test(`${finalUrl} ${title} ${bodyText ?? ''}`);

  if (!isAppleOfficialHttpsUrl(finalUrl)) {
    addCheck(
      'apple_login_page',
      'Apple 登录页',
      'error',
      'Apple 登录入口被重定向到非 Apple 官方 HTTPS 页面',
      {
        httpStatus,
        url: maskUrl(finalUrl),
        nextActions: nextActions(
          '检查 APPLE_WEB_CHECK_SIGN_IN_URL、出口代理、DNS 或网络拦截是否把 Apple 登录页重定向到了非 Apple 页面。',
          '修复后重跑 npm run apple-web:runtime-check -- --strict --apple-login-page。'
        )
      }
    );
    return;
  }

  if (typeof httpStatus === 'number' && httpStatus >= 400) {
    addCheck('apple_login_page', 'Apple 登录页', 'error', `Apple 登录页返回 HTTP ${httpStatus}`, {
      httpStatus,
      url: finalUrl,
      nextActions: nextActions(
        '检查 Apple 登录页是否被出口节点、地区、WAF 或网络策略拦截。',
        '更换 Apple 出口节点后重跑 npm run apple-web:runtime-check -- --strict --apple-login-page。'
      )
    });
    return;
  }

  if (!hasAppleSignal) {
    addCheck(
      'apple_login_page',
      'Apple 登录页',
      'warning',
      '已打开页面，但未识别到 Apple 页面特征',
      {
        httpStatus,
        url: finalUrl,
        nextActions: nextActions(
          '确认 APPLE_WEB_CHECK_SIGN_IN_URL 指向 Apple 官方登录入口。',
          '检查出口是否被重定向到非 Apple 页面或验证码/拦截页。'
        )
      }
    );
    return;
  }

  addCheck('apple_login_page', 'Apple 登录页', 'normal', 'Apple 登录页可打开；未输入账号或密码', {
    httpStatus,
    url: finalUrl
  });
}

async function main() {
  const startedAt = Date.now();
  const chromium = await loadChromium();

  addCheck(
    'worker_enabled',
    'Worker 开关',
    workerConsumerConflict ? 'error' : workerConsumerConfigured ? 'normal' : 'warning',
    workerConsumerConflict
      ? processRole === 'dedicated_worker' && !currentProcessConsumesTasks
        ? 'APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker requires APPLE_WEB_CHECK_WORKER_ENABLED=true；当前专用 Worker 进程不会消费 Apple 官网检查任务'
        : '当前进程声明专用 Worker 且会消费任务，但 APPLE_WEB_CHECK_PROCESS_ROLE 不是 dedicated_worker；请在 apple-web-worker 容器内运行本预检，或关闭普通 API 的 APPLE_WEB_CHECK_WORKER_ENABLED'
      : !currentProcessConsumesTasks
        ? dedicatedWorkerEnabled
          ? '当前进程不会消费 Apple 官网检查任务；专用 Worker 模式下请在 apple-web-worker 容器内运行本预检'
          : 'APPLE_WEB_CHECK_WORKER_ENABLED=false，官网检查任务会等待其他 Worker 或转人工'
        : processRole === 'dedicated_worker'
          ? '当前进程是专用 Apple 官网 Worker，允许消费 check_status 任务'
          : '当前进程允许消费 Apple 官网检查任务',
    {
      dedicatedWorkerEnabled,
      processRole,
      currentProcessConsumesTasks,
      workerConsumerConfigured,
      workerConsumerConflict,
      nextActions: workerConsumerConflict
        ? nextActions(
            '专用 Apple Worker 容器内设置 APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker 且 APPLE_WEB_CHECK_WORKER_ENABLED=true。',
            '普通 API 进程使用专用 Worker 时设置 APPLE_WEB_CHECK_WORKER_ENABLED=false，避免两个进程同时消费 check_status。'
          )
        : !workerConsumerConfigured
          ? nextActions(
              '开启 APPLE_WEB_CHECK_WORKER_ENABLED=true，或设置 APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true 并启动 apple-web-worker 容器。',
              '重跑 npm run apple-web:runtime-check -- --strict --apple-login-page。'
            )
          : []
    }
  );
  addCheck(
    'proxy_launch',
    'Playwright 代理',
    managedExitConfigured ? 'normal' : 'warning',
    proxyServer
      ? '已配置 Playwright proxy server'
      : singBoxApiUrl
        ? '未配置 Playwright proxy server；将依赖 sing-box / sidecar 控制 Apple 出口'
        : '未配置 APPLE_WEB_CHECK_PROXY_SERVER；若生产使用透明代理或宿主机出口，请人工确认',
    managedExitConfigured
      ? {}
      : {
          nextActions: nextActions(
            '配置 APPLE_WEB_CHECK_PROXY_SERVER，或配置 APPLE_WEB_CHECK_SING_BOX_API_URL 使用 sing-box sidecar。',
            '配置后重跑 npm run apple-web:runtime-check -- --strict --apple-login-page。'
          )
        }
  );
  await addSingBoxSidecarCheck();
  addCheck(
    'gateway_regions',
    '出口国家配置',
    expectedCountry
      ? gatewayRegions.includes(expectedCountry)
        ? 'normal'
        : 'error'
      : gatewayRegions.length
        ? 'normal'
        : 'warning',
    expectedCountry
      ? gatewayRegions.includes(expectedCountry)
        ? `期望出口国家 ${expectedCountry} 已在 APPLE_WEB_CHECK_GATEWAY_REGIONS 中声明`
        : `期望出口国家 ${expectedCountry} 未在 APPLE_WEB_CHECK_GATEWAY_REGIONS 中声明`
      : gatewayRegions.length
        ? `已声明出口国家 ${gatewayRegions.join(', ')}；本次会用检测到的出口国家校验是否在列表内`
        : '未声明 APPLE_WEB_CHECK_GATEWAY_REGIONS',
    expectedCountry && !gatewayRegions.includes(expectedCountry)
      ? {
          nextActions: nextActions(
            `把 ${expectedCountry} 加入 APPLE_WEB_CHECK_GATEWAY_REGIONS，或修正 APPLE_WEB_CHECK_EXPECTED_COUNTRY。`,
            '重跑 npm run apple-web:runtime-check -- --strict --apple-login-page。'
          )
        }
      : gatewayRegions.length
        ? {}
        : {
            nextActions: nextActions(
              '配置 APPLE_WEB_CHECK_GATEWAY_REGIONS，例如 US 或 MY,US，并确保与 Apple 出口节点国家一致。',
              '重跑 npm run apple-web:runtime-check -- --strict --apple-login-page。'
            )
          }
  );
  addCheck(
    'worker_config_fingerprint',
    'Worker 配置指纹',
    'normal',
    '已生成当前 Apple 官网 Worker 运行时配置指纹；后台生产证据必须匹配同一指纹',
    {
      workerConfigFingerprint
    }
  );

  const browserProfileDir = path.resolve(sessionDir, `.runtime-check-${randomUUID()}`);
  try {
    await assertWritableDirectory(browserProfileDir);
    addCheck('session_dir', '持久化会话目录', 'normal', '可创建临时浏览器资料目录并写入文件', {
      sessionDir
    });
  } catch (error) {
    addCheck(
      'session_dir',
      '持久化会话目录',
      'error',
      error instanceof Error ? error.message : '持久化会话目录不可写',
      {
        sessionDir,
        nextActions: nextActions(
          '确认 APPLE_WEB_CHECK_SESSION_DIR 所在目录在 Apple Worker 容器内存在且可写。',
          '如果使用 docker compose，确保持久化 session volume 已挂载到 apple-web-worker。'
        )
      }
    );
  }

  if (
    !chromium ||
    checks.some((check) => check.status === 'error' && check.key === 'session_dir')
  ) {
    await rm(browserProfileDir, { recursive: true, force: true }).catch(() => undefined);
    return printResult(startedAt, null);
  }

  let context = null;
  try {
    context = await chromium.launchPersistentContext(browserProfileDir, {
      headless,
      proxy: proxyServer ? { server: proxyServer } : undefined
    });
    addCheck(
      'persistent_context',
      '持久化浏览器上下文',
      'normal',
      'Playwright launchPersistentContext 可启动'
    );
    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);

    const ipResult = skipIpCheck
      ? { country: null, checkedUrl: null, ipDetected: false }
      : await detectExitCountry(page);
    if (skipIpCheck) {
      addCheck('exit_country', '出口 IP 国家', 'warning', '已跳过出口 IP 检测', {
        nextActions: nextActions(
          'full_auto 验收不要使用 --no-ip-check；移除该参数后重跑 runtime check。',
          '如果默认检测接口不可达，配置 APPLE_WEB_CHECK_IP_CHECK_URL 为可用检测接口。'
        )
      });
    }
    if (checkAppleLoginPage) {
      await probeAppleLoginPage(page);
    }
    return printResult(startedAt, ipResult);
  } catch (error) {
    addCheck(
      'persistent_context',
      '持久化浏览器上下文',
      'error',
      error instanceof Error ? error.message : 'Playwright 持久化浏览器上下文启动失败',
      {
        nextActions: nextActions(
          '确认 Playwright Chromium 已安装，Worker 容器具备运行浏览器所需系统库。',
          '如果配置了 APPLE_WEB_CHECK_PROXY_SERVER，确认代理地址格式和网络可达。'
        )
      }
    );
    return printResult(startedAt, null);
  } finally {
    if (context) await context.close().catch(() => undefined);
    await rm(browserProfileDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function printResult(startedAt, ipResult) {
  const status = getWorstStatus();
  const hasError = checks.some((check) => check.status === 'error');
  const hasWarning = checks.some((check) => check.status === 'warning');
  const ok = !hasError && (!strict || !hasWarning);
  const result = {
    ok,
    status,
    strict,
    envPrecedence: 'inherited process env > .env.production > .env',
    envFiles: envLoadReports,
    checkedAppleLoginPage: checkAppleLoginPage,
    country: ipResult?.country ?? null,
    expectedCountry,
    checkedUrl: ipResult?.checkedUrl ?? null,
    proxyConfigured: Boolean(proxyServer),
    proxyServerMasked: maskUrl(proxyServer),
    singBoxApiConfigured: Boolean(singBoxApiUrl),
    singBoxApiUrlMasked: maskUrl(singBoxApiUrl),
    dedicatedWorkerEnabled,
    processRole,
    currentProcessConsumesTasks,
    workerConsumerConfigured,
    workerConsumerConflict,
    gatewayRegions,
    sessionDir,
    headless,
    timeoutMs,
    workerConfigFingerprint,
    latencyMs: Date.now() - startedAt,
    checks
  };
  console.log(JSON.stringify(result, null, 2));
  if (!ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Apple web runtime check failed');
  process.exitCode = 1;
});
