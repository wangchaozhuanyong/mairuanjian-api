#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoPlaceholderSmokeInput } from './smoke-input-guard.mjs';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const args = process.argv.slice(2);
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];
const defaultSmokeInputName = 'apple-status-smoke.json';
const defaultIpCheckUrls = [
  'https://ipapi.co/json/',
  'https://ipwho.is/',
  'https://api.country.is/'
];
const allowedResultStatuses = new Set([
  'normal',
  'need_verify',
  'locked',
  'password_error',
  'risk',
  'unknown'
]);

function readText(path) {
  return readFileSync(path, 'utf8');
}

function parseEnvFile(path) {
  if (!existsSync(path)) return new Map();
  const values = new Map();
  for (const rawLine of readText(path).split(/\r?\n/)) {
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
  const values = parseEnvFile(path);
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
    path,
    exists: existsSync(path),
    keyCount: values.size,
    appliedCount,
    preservedInheritedCount
  });
}

function loadReleaseEnv() {
  loadEnvFile('.env');
  loadEnvFile('.env.production', { overrideLoaded: true });
}

function getArgValue(name) {
  const index = args.indexOf(name);
  if (index >= 0) return args[index + 1] || null;
  const prefix = `${name}=`;
  const match = args.find((item) => item.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function getDefaultSmokeInputDir() {
  return normalizeString(process.env.FULL_AUTOMATION_SMOKE_INPUT_DIR) ?? '/secure';
}

function getSmokeInputFile() {
  return (
    normalizeString(getArgValue('--input')) ??
    normalizeString(process.env.APPLE_STATUS_REAL_SMOKE_INPUT) ??
    resolve(getDefaultSmokeInputDir(), defaultSmokeInputName)
  );
}

function normalizeCountry(value) {
  return typeof value === 'string' && value.trim() ? value.trim().toUpperCase() : null;
}

function toRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function parseJson(text, source) {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('input root must be a JSON object');
    }
    return parsed;
  } catch (error) {
    throw new Error(
      `${source} must be a JSON object: ${error instanceof Error ? error.message : 'invalid JSON'}`,
      { cause: error }
    );
  }
}

function loadInput() {
  const inputFile = getSmokeInputFile();
  if (!existsSync(inputFile)) {
    throw new Error(
      `input file not found: ${inputFile}. Pass --input /secure/apple-status-smoke.json, set APPLE_STATUS_REAL_SMOKE_INPUT, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to the secure directory containing ${defaultSmokeInputName}.`
    );
  }
  return {
    inputFile,
    input: parseJson(readFileSync(inputFile, 'utf8'), inputFile)
  };
}

function getAppleAccount(input) {
  const account = toRecord(input.appleAccount);
  const appleId = normalizeString(account.appleId);
  const password = normalizeString(account.password);
  if (!appleId || !password) {
    throw new Error('appleAccount.appleId and appleAccount.password are required for status smoke');
  }
  return {
    id: normalizeString(account.id) || `status-smoke-${Date.now()}`,
    appleId,
    password,
    region: normalizeCountry(account.region) || 'US'
  };
}

function getManualInput(input) {
  const manualInput = toRecord(input.manualInput);
  const inputType = normalizeString(manualInput.inputType);
  const value = normalizeString(manualInput.value);
  if (!value) return null;
  if (
    inputType === 'verification_code' ||
    inputType === 'captcha' ||
    inputType === 'device_confirmation' ||
    inputType === 'note'
  ) {
    return { inputType, value };
  }
  return { inputType: 'verification_code', value };
}

function getExpectedResultStatus(input) {
  const expected = normalizeString(input.expectedResultStatus) ?? 'normal';
  if (!allowedResultStatuses.has(expected)) {
    throw new Error(
      'expectedResultStatus must be one of normal, need_verify, locked, password_error, risk, unknown'
    );
  }
  return expected;
}

function hashText(value) {
  return createHash('sha256').update(value).digest('hex');
}

function getTimeoutMs(input) {
  const raw = Number(input.timeoutMs ?? process.env.APPLE_WEB_CHECK_TIMEOUT_MS);
  return Number.isFinite(raw) && raw >= 10000 ? Math.floor(raw) : 45000;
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

function getIpCheckUrls(input) {
  return Array.from(
    new Set(
      [
        normalizeString(input.ipCheckUrl),
        normalizeString(process.env.APPLE_WEB_CHECK_IP_CHECK_URL),
        ...defaultIpCheckUrls
      ].filter(Boolean)
    )
  );
}

function getSignInUrl(input) {
  return (
    normalizeString(input.signInUrl) ??
    normalizeString(process.env.APPLE_WEB_CHECK_SIGN_IN_URL) ??
    'https://account.apple.com/sign-in'
  );
}

function getSessionDir(input, account) {
  const baseDir =
    normalizeString(input.sessionDir) ??
    normalizeString(process.env.APPLE_WEB_CHECK_SESSION_DIR) ??
    '.runtime/apple-web-sessions';
  const accountHash = hashText(`${account.region}:${account.appleId.trim().toLowerCase()}`).slice(
    0,
    32
  );
  return resolve(baseDir, `status-smoke-${account.region.toLowerCase()}-${accountHash}`);
}

function getPlaywrightProxy() {
  const server = normalizeString(process.env.APPLE_WEB_CHECK_PROXY_SERVER);
  return server ? { server } : undefined;
}

function getAppleWebWorkerConfigFingerprint({ timeoutMs, ipCheckUrls }) {
  const proxyServer = normalizeString(process.env.APPLE_WEB_CHECK_PROXY_SERVER);
  const singBoxApiUrl = normalizeString(process.env.APPLE_WEB_CHECK_SING_BOX_API_URL);
  const singBoxApiSecret = normalizeString(process.env.APPLE_WEB_CHECK_SING_BOX_API_SECRET);
  const singBoxSelector =
    normalizeString(process.env.APPLE_WEB_CHECK_SING_BOX_SELECTOR) ?? 'apple-web';
  const source = {
    adapterVersion: normalizeString(process.env.APPLE_WEB_CHECK_ADAPTER_VERSION) ?? 'apple-web-v1',
    headless: process.env.APPLE_WEB_CHECK_HEADLESS !== 'false',
    timeoutMs,
    sessionDir:
      normalizeString(process.env.APPLE_WEB_CHECK_SESSION_DIR) ?? '.runtime/apple-web-sessions',
    proxyServerHash: proxyServer ? hashText(proxyServer) : null,
    singBoxApiUrlHash: singBoxApiUrl ? hashText(singBoxApiUrl) : null,
    singBoxApiSecretHash: singBoxApiSecret ? hashText(singBoxApiSecret) : null,
    singBoxSelector,
    ipCheckUrls,
    fallbackGatewayRegions: parseCountryList(process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS)
  };
  return `sha256:${hashText(JSON.stringify(source))}`;
}

function redactText(text, sensitiveValues = []) {
  let value = String(text ?? '');
  for (const sensitive of sensitiveValues) {
    if (sensitive) value = value.split(sensitive).join('[REDACTED]');
  }
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/\b\d{6,}\b/g, '[REDACTED_NUMBER]');
}

function redactValue(value, sensitiveValues) {
  if (typeof value === 'string') return redactText(value, sensitiveValues);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, sensitiveValues));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redactValue(item, sensitiveValues)])
    );
  }
  return value;
}

function sanitizeUrl(value) {
  try {
    const url = new URL(value);
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

function isAppleOfficialEvidenceUrl(value, { rejectCredentialPage = false } = {}) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      (hostname === 'apple.com' || hostname.endsWith('.apple.com')) &&
      (!rejectCredentialPage || !isAppleCredentialPageUrl(url))
    );
  } catch {
    return false;
  }
}

function isAppleCredentialPageUrl(url) {
  return /\/(sign-?in|auth|authorize)\b/i.test(url.pathname);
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

function includesAny(value, patterns) {
  return patterns.some((pattern) => value.includes(pattern));
}

async function findFirstVisibleLocator(page, selectors) {
  for (const selector of selectors) {
    for (const frame of page.frames()) {
      const locator = frame.locator(selector).first();
      if (
        (await locator.count().catch(() => 0)) > 0 &&
        (await locator.isVisible().catch(() => false))
      ) {
        return locator;
      }
    }
  }
  return null;
}

async function clickFirstVisibleLocator(page, selectors) {
  const locator = await findFirstVisibleLocator(page, selectors);
  if (locator) await locator.click().catch(() => undefined);
}

async function getPageText(page) {
  const texts = await Promise.all(
    page.frames().map((frame) => frame.textContent('body').catch(() => ''))
  );
  return texts.filter(Boolean).join('\n').toLowerCase();
}

function isManualChallengeText(value) {
  return includesAny(value, [
    'two-factor',
    'two factor',
    'two step',
    'verification code',
    'enter the code',
    'captcha',
    'verify your identity',
    'verify your account',
    'trusted phone number',
    'trusted device',
    'approve this sign in',
    '验证码',
    '验证代码',
    '双重认证',
    '两步验证',
    '验证你的身份',
    '受信任电话号码',
    '受信任设备'
  ]);
}

function isPasswordErrorText(value) {
  return includesAny(value, [
    'incorrect password',
    'password is incorrect',
    'apple account or password was incorrect',
    'apple id or password was incorrect',
    'invalid apple id or password',
    'does not match our records',
    "couldn't find an apple account",
    'could not find an apple account',
    'unable to find an apple account',
    '密码错误',
    '密码不正确',
    '账号或密码不正确',
    'apple id 或密码不正确',
    '找不到 apple'
  ]);
}

function isLockedText(value) {
  return includesAny(value, [
    'locked',
    'disabled',
    'not active',
    'not available',
    'cannot be used',
    'can’t be used',
    "can't be used",
    '已锁定',
    '已停用',
    '不可用',
    '无法使用',
    '未激活'
  ]);
}

function isRiskText(value) {
  return includesAny(value, [
    'security reasons',
    'security concern',
    'risk',
    'suspicious',
    'too many attempts',
    'temporarily unavailable',
    '安全原因',
    '安全问题',
    '风险',
    '可疑',
    '尝试次数过多',
    '暂时无法'
  ]);
}

function isSignedInAccountPage(page, pageText) {
  const urls = page
    .frames()
    .map((frame) => frame.url().toLowerCase())
    .join(' ');
  const onAccountDomain = urls.includes('account.apple.com');
  const stillOnLoginFlow = includesAny(urls, ['/sign-in', '/signin', '/auth/', '/authorize']);
  const hasAccountShellText = includesAny(pageText, [
    'personal information',
    'sign-in and security',
    'account security',
    'payment methods',
    'devices',
    'sign out',
    'sign-out',
    '个人信息',
    '登录与安全',
    '账户安全',
    '付款方式',
    '设备',
    '退出登录'
  ]);
  return onAccountDomain && !stillOnLoginFlow && hasAccountShellText;
}

function summarizeApplePageResult(pageText, fallback, sensitiveValues) {
  const normalized = redactText(pageText, sensitiveValues).replace(/\s+/g, ' ').trim();
  return normalized ? `${fallback}: ${normalized.slice(0, 240)}` : fallback;
}

async function buildApplePageEvidence(page, pageText, sensitiveValues, resultStatus) {
  const pageUrl = sanitizeUrl(page.url());
  const pageTitle = redactText((await page.title().catch(() => '')) || '', sensitiveValues).slice(
    0,
    160
  );
  const pageSummary = summarizeApplePageResult(
    pageText,
    'Apple official page evidence',
    sensitiveValues
  );
  return {
    pageUrl,
    pageTitle: pageTitle || null,
    pageSummary,
    checkedAt: new Date().toISOString(),
    resultStatus,
    source: 'apple_status_real_smoke'
  };
}

function resolveVerificationRequired(pageText, sensitiveValues) {
  return {
    resultStatus: 'need_verify',
    status: 'need_review',
    errorCode: 'apple_verification_required',
    message: summarizeApplePageResult(
      pageText,
      'Apple official page requires verification, device confirmation, CAPTCHA, or identity check',
      sensitiveValues
    )
  };
}

function resolveSignedInStatus(page, pageText, sensitiveValues) {
  if (isPasswordErrorText(pageText)) {
    return {
      resultStatus: 'password_error',
      status: 'success',
      message: summarizeApplePageResult(
        pageText,
        'Apple official page reports incorrect account or password',
        sensitiveValues
      )
    };
  }
  if (isLockedText(pageText)) {
    return {
      resultStatus: 'locked',
      status: 'success',
      message: summarizeApplePageResult(
        pageText,
        'Apple official page reports account locked, disabled, or unavailable',
        sensitiveValues
      )
    };
  }
  if (isRiskText(pageText)) {
    return {
      resultStatus: 'risk',
      status: 'success',
      message: summarizeApplePageResult(
        pageText,
        'Apple official page reports account security risk',
        sensitiveValues
      )
    };
  }
  if (isManualChallengeText(pageText))
    return resolveVerificationRequired(pageText, sensitiveValues);
  if (isSignedInAccountPage(page, pageText)) {
    return {
      resultStatus: 'normal',
      status: 'success',
      message: 'Successfully signed in to Apple Account management page'
    };
  }
  return {
    resultStatus: 'unknown',
    status: 'manual_required',
    errorCode: 'apple_page_unclassified',
    message: 'Apple official page result could not be classified safely'
  };
}

async function tryFillSegmentedCodeInputs(page, value) {
  const selectors = [
    'input[aria-label*="digit" i]',
    'input[id*="char" i]',
    'input[type="tel"]',
    'input[inputmode="numeric"]'
  ];
  for (const frame of page.frames()) {
    for (const selector of selectors) {
      const inputs = frame.locator(selector);
      const count = await inputs.count().catch(() => 0);
      if (count < 2 || count > value.length) continue;
      let filled = 0;
      for (let index = 0; index < Math.min(count, value.length); index += 1) {
        const input = inputs.nth(index);
        if (!(await input.isVisible().catch(() => false))) continue;
        await input.fill(value[index] ?? '').catch(() => undefined);
        filled += 1;
      }
      if (filled >= Math.min(count, value.length)) return true;
    }
  }
  return false;
}

async function trySubmitManualChallengeInput(page, manualInput) {
  if (!manualInput || manualInput.inputType === 'note') return false;
  const value = manualInput.value.trim();
  if (!value) return false;
  const segmented = await tryFillSegmentedCodeInputs(page, value);
  if (!segmented) {
    const input = await findFirstVisibleLocator(page, [
      'input[type="tel"]',
      'input[inputmode="numeric"]',
      'input[name*="code" i]',
      'input[id*="code" i]',
      'input[autocomplete="one-time-code"]',
      'input[type="text"]'
    ]);
    if (!input) return false;
    await input.fill(value).catch(async () => {
      await input.type(value).catch(() => undefined);
    });
  }
  await clickFirstVisibleLocator(page, [
    'button[type="submit"]',
    'button:has-text("Verify")',
    'button:has-text("Continue")',
    'button:has-text("验证")',
    'button:has-text("继续")',
    '#sign-in'
  ]);
  return true;
}

async function detectExitCountry(page, ipCheckUrls, expectedCountry, timeoutMs) {
  if (!expectedCountry) return { skipped: true, matched: true };
  let last = null;
  for (const url of ipCheckUrls) {
    const startedAt = Date.now();
    const response = await page
      .goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      .catch(() => null);
    const text = response
      ? await response.text()
      : ((await page.textContent('body').catch(() => null)) ?? '{}');
    const data = parseJsonObject(text) ?? {};
    const countryCode = readCountry(data);
    last = {
      checkedUrl: url,
      countryCode,
      ipDetected: Boolean(data.ip),
      latencyMs: Date.now() - startedAt,
      matched: countryCode === expectedCountry
    };
    if (countryCode) return last;
  }
  return last ?? { checkedUrl: null, countryCode: null, ipDetected: false, matched: false };
}

async function runStatusSmoke({ input, account, sensitiveValues }) {
  const { chromium } = await import('playwright');
  const timeoutMs = getTimeoutMs(input);
  const ipCheckUrls = getIpCheckUrls(input);
  const expectedCountry =
    normalizeCountry(input.expectedCountry) ??
    normalizeCountry(process.env.APPLE_WEB_CHECK_EXPECTED_COUNTRY);
  const signInUrl = getSignInUrl(input);
  const sessionDir = getSessionDir(input, account);
  const locale = normalizeString(input.locale) ?? 'en-US';
  const timezone = normalizeString(input.timezone) ?? 'UTC';
  const headless = process.env.APPLE_WEB_CHECK_HEADLESS !== 'false';
  const workerConfigFingerprint = getAppleWebWorkerConfigFingerprint({
    timeoutMs,
    ipCheckUrls
  });

  if (!isAppleOfficialEvidenceUrl(signInUrl)) {
    return {
      status: 'failed',
      resultStatus: 'unknown',
      errorCode: 'apple_sign_in_url_not_official',
      message:
        'APPLE_WEB_CHECK_SIGN_IN_URL or input.signInUrl must point to an Apple official HTTPS page',
      workerConfigFingerprint
    };
  }

  await mkdir(sessionDir, { recursive: true });
  const context = await chromium.launchPersistentContext(sessionDir, {
    headless,
    proxy: getPlaywrightProxy(),
    locale,
    timezoneId: timezone
  });

  try {
    const page = context.pages()[0] ?? (await context.newPage());
    page.setDefaultTimeout(timeoutMs);

    const exitCheck = await detectExitCountry(page, ipCheckUrls, expectedCountry, timeoutMs);
    if (expectedCountry && !exitCheck.matched) {
      return {
        status: 'failed',
        resultStatus: 'unknown',
        errorCode: 'exit_country_mismatch',
        message: `Exit country mismatch: expected ${expectedCountry}, actual ${exitCheck.countryCode ?? 'UNKNOWN'}`,
        exitCheck,
        workerConfigFingerprint
      };
    }

    await page.goto(signInUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    await page.waitForLoadState('networkidle', { timeout: timeoutMs }).catch(() => undefined);

    const emailInput = await findFirstVisibleLocator(page, [
      'input[type="email"]',
      'input[name="accountName"]',
      '#account_name_text_field',
      'input[id*="account"]'
    ]);
    if (!emailInput) {
      const pageText = await getPageText(page);
      return {
        status: 'manual_required',
        resultStatus: 'unknown',
        errorCode: 'apple_email_input_not_found',
        message: 'Apple sign-in account input was not recognized; update the Worker adapter',
        applePageEvidence: await buildApplePageEvidence(page, pageText, sensitiveValues, 'unknown'),
        exitCheck,
        workerConfigFingerprint
      };
    }

    await emailInput.fill(account.appleId);
    await clickFirstVisibleLocator(page, [
      'button[type="submit"]',
      'button:has-text("Continue")',
      'button:has-text("继续")',
      '#sign-in'
    ]);
    await page.waitForLoadState('networkidle', { timeout: timeoutMs }).catch(() => undefined);

    const passwordInput = await findFirstVisibleLocator(page, [
      'input[type="password"]',
      'input[name="password"]',
      '#password_text_field'
    ]);
    if (!passwordInput) {
      const pageText = await getPageText(page);
      const result = isManualChallengeText(pageText)
        ? resolveVerificationRequired(pageText, sensitiveValues)
        : {
            status: 'manual_required',
            resultStatus: 'unknown',
            errorCode: 'apple_password_input_not_found',
            message: 'Apple sign-in password input was not recognized; update the Worker adapter'
          };
      return {
        ...result,
        applePageEvidence: await buildApplePageEvidence(
          page,
          pageText,
          sensitiveValues,
          result.resultStatus
        ),
        exitCheck,
        workerConfigFingerprint
      };
    }

    await passwordInput.fill(account.password);
    await clickFirstVisibleLocator(page, [
      'button[type="submit"]',
      'button:has-text("Sign In")',
      'button:has-text("登录")',
      'button:has-text("继续")',
      '#sign-in'
    ]);
    await page.waitForLoadState('networkidle', { timeout: timeoutMs }).catch(() => undefined);

    const pageText = await getPageText(page);
    let result;
    if (isManualChallengeText(pageText)) {
      const manualInputUsed = await trySubmitManualChallengeInput(page, getManualInput(input));
      if (manualInputUsed) {
        await page.waitForLoadState('networkidle', { timeout: timeoutMs }).catch(() => undefined);
        const nextPageText = await getPageText(page);
        result = isManualChallengeText(nextPageText)
          ? resolveVerificationRequired(nextPageText, sensitiveValues)
          : resolveSignedInStatus(page, nextPageText, sensitiveValues);
        return {
          ...result,
          manualInputUsed: true,
          applePageEvidence: await buildApplePageEvidence(
            page,
            nextPageText,
            sensitiveValues,
            result.resultStatus
          ),
          exitCheck,
          workerConfigFingerprint
        };
      }
      result = resolveVerificationRequired(pageText, sensitiveValues);
    } else {
      result = resolveSignedInStatus(page, pageText, sensitiveValues);
    }

    return {
      ...result,
      applePageEvidence: await buildApplePageEvidence(
        page,
        pageText,
        sensitiveValues,
        result.resultStatus
      ),
      exitCheck,
      workerConfigFingerprint
    };
  } finally {
    await context.close();
  }
}

function validateSmokeResult(result, expectedResultStatus) {
  const failures = [];
  if (result.resultStatus !== expectedResultStatus) {
    failures.push(
      `resultStatus must match expectedResultStatus ${expectedResultStatus}, got ${result.resultStatus}`
    );
  }
  const evidence = toRecord(result.applePageEvidence);
  if (
    !evidence.pageUrl ||
    !isAppleOfficialEvidenceUrl(evidence.pageUrl, {
      rejectCredentialPage: expectedResultStatus === 'normal'
    })
  ) {
    failures.push('applePageEvidence.pageUrl must be an Apple official page URL');
  }
  if (!normalizeString(evidence.checkedAt) || Number.isNaN(Date.parse(evidence.checkedAt))) {
    failures.push('applePageEvidence.checkedAt must be a valid timestamp');
  }
  if (!normalizeString(evidence.pageSummary) && !normalizeString(evidence.pageTitle)) {
    failures.push('applePageEvidence.pageSummary or pageTitle is required');
  }
  if (expectedResultStatus === 'normal' && result.status !== 'success') {
    failures.push('normal status smoke must finish with status=success');
  }
  return failures;
}

function printHeader({ inputFile, input, account, expectedResultStatus }) {
  console.log('Apple status real smoke');
  console.log('=======================');
  console.log(`Generated at: ${new Date().toISOString()}`);
  console.log(
    'Mode: real Apple official sign-in smoke for one explicitly supplied test Apple account. No database rows, platform APIs, notifications, commits, or pushes are changed.'
  );
  console.log(
    'The smoke may create local Playwright session files under the configured APPLE_WEB_CHECK_SESSION_DIR.'
  );
  console.log('Secret values are never printed.');
  console.log(`Input: ${inputFile}`);
  console.log(`Apple account: ${redactText(account.appleId, [account.appleId])}`);
  console.log(`Expected result status: ${expectedResultStatus}`);
  console.log(`Sign-in URL: ${getSignInUrl(input)}`);
  console.log(
    `Expected country: ${
      normalizeCountry(input.expectedCountry) ??
      normalizeCountry(process.env.APPLE_WEB_CHECK_EXPECTED_COUNTRY) ??
      '(not enforced)'
    }`
  );
  console.log(
    'Evidence required: matching resultStatus, Apple official page URL, checkedAt, and page summary/title.'
  );
  console.log(
    'Env precedence: inherited process env > .env.production > .env. Secret values are never printed.'
  );
  for (const report of envLoadReports) {
    console.log(
      `Loaded ${report.path}: ${report.exists ? `${report.appliedCount}/${report.keyCount} keys applied` : 'missing'}${
        report.preservedInheritedCount
          ? `, ${report.preservedInheritedCount} inherited keys preserved`
          : ''
      }`
    );
  }
  console.log();
}

async function main() {
  loadReleaseEnv();
  const { inputFile, input } = loadInput();
  assertNoPlaceholderSmokeInput(input, 'Apple status real smoke');
  const account = getAppleAccount(input);
  const expectedResultStatus = getExpectedResultStatus(input);
  const sensitiveValues = [
    account.appleId,
    account.password,
    normalizeString(toRecord(input.manualInput).value)
  ].filter(Boolean);
  printHeader({ inputFile, input, account, expectedResultStatus });

  const result = await runStatusSmoke({ input, account, sensitiveValues });
  const failures = validateSmokeResult(result, expectedResultStatus);
  const redactedResult = redactValue(result, sensitiveValues);

  if (!failures.length) {
    console.log('Smoke result: passed');
    console.log(JSON.stringify(redactedResult, null, 2));
    console.log();
    console.log(
      'Next: create a normal queued check_status task in production, let the Worker write database evidence, then rerun npm run automation:evidence-status:strict.'
    );
    return;
  }

  console.error('Smoke result: failed');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  console.error(JSON.stringify(redactedResult, null, 2));
  console.error();
  console.error(
    'This failure means Apple status automation is not proven for the requested scenario yet.'
  );
  console.error(
    'Fix the Apple exit node, session, selector, credentials, verification handoff, or expectedResultStatus, then rerun with a disposable test account.'
  );
  process.exitCode = 1;
}

main().catch((error) => {
  console.error('Apple status real smoke failed before completion.');
  console.error(error instanceof Error ? redactText(error.message) : 'Unknown error');
  process.exitCode = 1;
});
