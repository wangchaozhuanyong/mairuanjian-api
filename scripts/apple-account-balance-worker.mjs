#!/usr/bin/env node

import crypto from 'node:crypto';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_SIGN_IN_URL = 'https://account.apple.com/sign-in';
const DEFAULT_BALANCE_URL = 'https://account.apple.com/account/manage';
const DEFAULT_SESSION_DIR = '.runtime/apple-account-balance-sessions';
const DEFAULT_TIMEOUT_MS = 60_000;
const SESSION_LOCK_RETRY_MS = 500;

function readStdin() {
  return new Promise((resolve, reject) => {
    let input = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      input += chunk;
    });
    process.stdin.on('error', reject);
    process.stdin.on('end', () => resolve(input));
  });
}

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function getTimeoutMs() {
  const value = Number(process.env.APPLE_BALANCE_WORKER_BROWSER_TIMEOUT_MS);
  return Number.isInteger(value) && value >= 5_000 && value <= 600_000 ? value : DEFAULT_TIMEOUT_MS;
}

function getSignInUrl() {
  return (
    normalizeString(process.env.APPLE_BALANCE_WORKER_SIGN_IN_URL) ||
    normalizeString(process.env.APPLE_WEB_CHECK_SIGN_IN_URL) ||
    DEFAULT_SIGN_IN_URL
  );
}

function getBalanceUrl() {
  return normalizeString(process.env.APPLE_BALANCE_WORKER_BALANCE_URL) || DEFAULT_BALANCE_URL;
}

function getSessionRoot() {
  return normalizeString(process.env.APPLE_BALANCE_WORKER_SESSION_DIR) || DEFAULT_SESSION_DIR;
}

function getProxy() {
  const server =
    normalizeString(process.env.APPLE_BALANCE_WORKER_PROXY_SERVER) ||
    normalizeString(process.env.APPLE_WEB_CHECK_PROXY_SERVER);
  return server ? { server } : undefined;
}

function isAppleOfficialUrl(value) {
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

function nonOfficialUrlResult(envKey) {
  return result('failed', `${envKey} 必须指向 Apple 官方 HTTPS 页面`, {
    errorCode: 'apple_balance_worker_non_official_url',
    resultPayload: {
      source: 'apple_account_balance_worker',
      workerStatus: 'failed',
      configuredUrlName: envKey
    }
  });
}

function normalizeInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value;
}

function getAccount(input) {
  const account = input.appleAccount;
  if (!account || typeof account !== 'object' || Array.isArray(account)) return {};
  return account;
}

function getInputPayload(input) {
  const payload = input.inputPayload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {};
  return payload;
}

function getAccountSessionKey(account) {
  const stableKey = String(account.id || account.appleId || 'default');
  return crypto.createHash('sha256').update(stableKey).digest('hex').slice(0, 32);
}

function getSessionDirForAccount(account) {
  return path.resolve(process.cwd(), getSessionRoot(), getAccountSessionKey(account));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getSessionLockTimeoutMs() {
  return Math.min(Math.max(getTimeoutMs(), 30_000), 600_000);
}

function getSessionLockStaleMs() {
  return Math.max(getSessionLockTimeoutMs() * 4, 30 * 60_000);
}

async function acquireSessionLock(userDataDir) {
  const lockDir = `${userDataDir}.lock`;
  const deadline = Date.now() + getSessionLockTimeoutMs();

  for (;;) {
    try {
      await mkdir(lockDir, { recursive: false, mode: 0o700 });
      await writeFile(
        path.join(lockDir, 'owner.json'),
        JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() })
      ).catch(() => undefined);
      return () => rm(lockDir, { recursive: true, force: true }).catch(() => undefined);
    } catch (error) {
      if (!error || typeof error !== 'object' || error.code !== 'EEXIST') throw error;

      const lockStat = await stat(lockDir).catch(() => null);
      if (lockStat && Date.now() - lockStat.mtimeMs > getSessionLockStaleMs()) {
        await rm(lockDir, { recursive: true, force: true }).catch(() => undefined);
        continue;
      }

      if (Date.now() >= deadline) {
        const timeout = new Error('Apple 余额查询账号登录态正在被另一个批次使用，请稍后重试');
        timeout.code = 'SESSION_LOCK_TIMEOUT';
        throw timeout;
      }

      await sleep(SESSION_LOCK_RETRY_MS);
    }
  }
}

async function createPersistentContext(chromium, account) {
  const userDataDir = getSessionDirForAccount(account);
  await mkdir(userDataDir, { recursive: true, mode: 0o700 });
  const releaseLock = await acquireSessionLock(userDataDir);

  try {
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: process.env.APPLE_BALANCE_WORKER_HEADLESS !== 'false',
      proxy: getProxy(),
      locale: process.env.APPLE_BALANCE_WORKER_LOCALE || 'en-US',
      timezoneId: process.env.APPLE_BALANCE_WORKER_TIMEZONE || 'America/Los_Angeles'
    });
    return { context, releaseLock };
  } catch (error) {
    await releaseLock();
    throw error;
  }
}

async function firstVisible(page, selectors) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.isVisible().catch(() => false)) return locator;
  }
  return null;
}

async function clickFirst(page, selectors) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.isVisible().catch(() => false)) {
      await locator.click().catch(() => undefined);
      return true;
    }
  }
  return false;
}

async function clickButtonByText(page, pattern) {
  const button = page.getByRole('button', { name: pattern }).first();
  if (await button.isVisible().catch(() => false)) {
    await button.click().catch(() => undefined);
    return true;
  }
  return false;
}

async function pageText(page) {
  return ((await page.textContent('body').catch(() => '')) || '').replace(/\s+/g, ' ').trim();
}

function redact(text, sensitiveValues) {
  let value = String(text || '');
  for (const sensitive of sensitiveValues) {
    if (!sensitive) continue;
    value = value.split(String(sensitive)).join('[REDACTED]');
  }
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/\b\d{6,}\b/g, '[REDACTED_NUMBER]');
}

function summarize(text, sensitiveValues) {
  return redact(text, sensitiveValues).slice(0, 240);
}

function isManualChallengeText(text) {
  return /验证码|验证|安全|captcha|verification code|two-factor|two factor|trusted device|security code|verify your identity/i.test(
    text
  );
}

function isPasswordErrorText(text) {
  return /密码错误|incorrect password|password is incorrect|apple id or password|your apple id or password was incorrect/i.test(
    text
  );
}

function getManualInput(inputPayload) {
  return normalizeString(
    inputPayload.verificationCode ??
      inputPayload.manualCode ??
      inputPayload.challengeCode ??
      inputPayload.securityCode ??
      inputPayload.oneTimeCode
  );
}

async function trySubmitManualChallengeInput(page, inputPayload) {
  const value = getManualInput(inputPayload);
  if (!value) return false;

  const segmented = await tryFillSegmentedCodeInputs(page, value);
  if (!segmented) {
    const input = await firstVisible(page, [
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

  await clickFirst(page, [
    'button[type="submit"]',
    'button:has-text("Verify")',
    'button:has-text("Continue")',
    'button:has-text("验证")',
    'button:has-text("继续")',
    '#sign-in'
  ]);
  return true;
}

async function tryFillSegmentedCodeInputs(page, value) {
  const inputs = await page
    .locator('input[aria-label*="digit" i], input[id*="char" i], input[inputmode="numeric"]')
    .all()
    .catch(() => []);
  if (inputs.length < 2) return false;

  const digits = value.replace(/\D/g, '').split('');
  if (!digits.length) return false;

  for (let index = 0; index < inputs.length && index < digits.length; index += 1) {
    await inputs[index].fill(digits[index]).catch(async () => {
      await inputs[index].type(digits[index]).catch(() => undefined);
    });
  }
  return true;
}

async function trySignIn(page, account, inputPayload, sensitiveValues) {
  const signInUrl = getSignInUrl();
  if (!isAppleOfficialUrl(signInUrl)) {
    return {
      ok: false,
      message: 'APPLE_BALANCE_WORKER_SIGN_IN_URL 必须指向 Apple 官方 HTTPS 页面',
      errorCode: 'apple_balance_worker_non_official_url'
    };
  }

  await page.goto(signInUrl, { waitUntil: 'domcontentloaded', timeout: getTimeoutMs() });
  await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);

  const accountInput = await firstVisible(page, [
    'input[type="email"]',
    'input[name="accountName"]',
    '#account_name_text_field',
    'input[id*="account"]',
    'input[name*="account"]'
  ]);
  if (!accountInput) return { ok: true };

  await accountInput.fill(account.appleId);
  await clickButtonByText(page, /continue|next|sign in|登录|继续/i);
  await clickFirst(page, ['button[type="submit"]', '#sign-in']);
  await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);

  const passwordInput = await firstVisible(page, [
    'input[type="password"]',
    'input[name="password"]',
    '#password_text_field'
  ]);
  if (!passwordInput) {
    const text = await pageText(page);
    return isManualChallengeText(text)
      ? {
          ok: false,
          manual: true,
          message: summarize('Apple 要求人工验证后才能查询账号余额', sensitiveValues)
        }
      : { ok: false, message: 'Apple 登录页密码输入框无法识别，需要更新余额 Worker' };
  }

  await passwordInput.fill(account.password);
  await clickButtonByText(page, /sign in|continue|next|登录|继续/i);
  await clickFirst(page, ['button[type="submit"]', '#sign-in']);
  await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);

  let text = await pageText(page);
  if (isPasswordErrorText(text)) {
    return { ok: false, message: 'Apple ID 或密码错误，无法查询账号余额' };
  }
  if (isManualChallengeText(text)) {
    const manualInputUsed = await trySubmitManualChallengeInput(page, inputPayload);
    if (!manualInputUsed) {
      return { ok: false, manual: true, message: 'Apple 要求验证码、设备确认或 CAPTCHA' };
    }
    await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);
    text = await pageText(page);
    if (isManualChallengeText(text)) {
      return { ok: false, manual: true, message: 'Apple 仍要求人工验证' };
    }
  }

  return { ok: true };
}

function normalizeAppleUrl(value) {
  try {
    const url = new URL(value);
    if (!isAppleOfficialUrl(url.href)) return null;
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

function isAppleSignInUrl(value) {
  try {
    const url = new URL(value);
    if (!isAppleOfficialUrl(url.href)) return false;
    return /\/sign-?in\b/i.test(url.pathname);
  } catch {
    return false;
  }
}

async function isCredentialEntryPage(page) {
  if (isAppleSignInUrl(page.url())) return true;
  return Boolean(
    await firstVisible(page, [
      'input[type="email"]',
      'input[name="accountName"]',
      '#account_name_text_field',
      'input[id*="account"]',
      'input[name*="account"]',
      'input[type="password"]',
      'input[name="password"]',
      '#password_text_field'
    ])
  );
}

async function buildApplePageEvidence(page, sensitiveValues) {
  const text = await pageText(page);
  return {
    pageUrl: normalizeAppleUrl(page.url()),
    pageTitle: redact(await page.title().catch(() => 'Apple Account Balance'), sensitiveValues),
    checkedAt: new Date().toISOString(),
    pageSummary: summarize(text, sensitiveValues)
  };
}

async function buildSuccessApplePageEvidence(page, sensitiveValues) {
  const evidence = await buildApplePageEvidence(page, sensitiveValues);
  return evidence.pageUrl ? evidence : null;
}

function getCurrencyFromHint(account) {
  const value = normalizeString(account.currency);
  return value ? value.toUpperCase() : 'USD';
}

function getSelectorTextCandidates(page) {
  const selector = normalizeString(process.env.APPLE_BALANCE_WORKER_BALANCE_SELECTOR);
  return selector
    ? [
        page
          .locator(selector)
          .first()
          .textContent()
          .catch(() => '')
      ]
    : [];
}

async function parseBalanceFromPage(page, account) {
  const candidates = [];
  for (const promise of getSelectorTextCandidates(page)) {
    candidates.push(await promise);
  }
  candidates.push(await pageText(page));

  const currencyHint = getCurrencyFromHint(account);
  for (const candidate of candidates) {
    const balance = parseBalance(candidate, currencyHint);
    if (balance) return balance;
  }
  return null;
}

function parseBalance(text, currencyHint) {
  const value = String(text || '').replace(/\s+/g, ' ');
  const focused = getBalanceFocusedText(value);

  const currencyPatterns = [
    { currency: 'USD', regex: /\$\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/ },
    { currency: 'CNY', regex: /(?:¥|CNY|RMB)\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/i },
    { currency: 'JPY', regex: /(?:¥|JPY)\s*([0-9]+(?:,[0-9]{3})*)/i },
    { currency: 'EUR', regex: /€\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/ },
    { currency: 'GBP', regex: /£\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/ }
  ];

  for (const { currency, regex } of currencyPatterns) {
    const match = focused.match(regex);
    if (match?.[1]) return { balance: normalizeAmount(match[1]), currency };
  }

  const codeBefore = focused.match(
    /\b(USD|CNY|RMB|JPY|EUR|GBP|AUD|CAD|HKD|SGD)\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)\b/i
  );
  if (codeBefore?.[2]) {
    return {
      balance: normalizeAmount(codeBefore[2]),
      currency: codeBefore[1].toUpperCase() === 'RMB' ? 'CNY' : codeBefore[1].toUpperCase()
    };
  }

  const codeAfter = focused.match(
    /\b([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)\s*(USD|CNY|RMB|JPY|EUR|GBP|AUD|CAD|HKD|SGD)\b/i
  );
  if (codeAfter?.[1]) {
    return {
      balance: normalizeAmount(codeAfter[1]),
      currency: codeAfter[2].toUpperCase() === 'RMB' ? 'CNY' : codeAfter[2].toUpperCase()
    };
  }

  const plainNearBalance = focused.match(
    /(?:balance|credit|余额|账户余额|store credit)[^0-9]{0,40}([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/i
  );
  if (plainNearBalance?.[1]) {
    return { balance: normalizeAmount(plainNearBalance[1]), currency: currencyHint };
  }

  return null;
}

function getBalanceFocusedText(text) {
  const match = text.match(/.{0,120}(balance|credit|余额|账户余额|store credit).{0,160}/i);
  return match?.[0] || text.slice(0, 2000);
}

function normalizeAmount(value) {
  const amount = String(value).replace(/,/g, '');
  return amount.includes('.') ? amount : `${amount}.00`;
}

function result(status, message, extra = {}) {
  return {
    status,
    message,
    ...extra
  };
}

function contractCheckResult(input) {
  return result('manual_required', 'Apple 账号余额 Worker 合同检查通过；合成任务不登录 Apple', {
    errorCode: 'apple_balance_worker_contract_check_only',
    resultPayload: {
      source: 'apple_account_balance_worker',
      workerStatus: 'manual_required',
      receivedTaskType: input.taskType || 'check_balance',
      contractCheck: true
    }
  });
}

async function queryAppleAccountBalance(input) {
  if (input.contractCheck === true || process.env.APPLE_BALANCE_WORKER_CONTRACT_CHECK === 'true') {
    return contractCheckResult(input);
  }

  const account = getAccount(input);
  const appleId = normalizeString(account.appleId);
  const password = normalizeString(account.password);
  if (!appleId || !password) {
    return result('manual_required', 'Apple 账号余额 Worker 缺少 Apple ID 或密码', {
      errorCode: 'apple_balance_worker_missing_credentials'
    });
  }
  if (!isAppleOfficialUrl(getSignInUrl())) {
    return nonOfficialUrlResult('APPLE_BALANCE_WORKER_SIGN_IN_URL');
  }
  if (!isAppleOfficialUrl(getBalanceUrl())) {
    return nonOfficialUrlResult('APPLE_BALANCE_WORKER_BALANCE_URL');
  }

  const inputPayload = getInputPayload(input);
  const sensitiveValues = [
    appleId,
    password,
    normalizeString(inputPayload.verificationCode),
    normalizeString(inputPayload.manualCode),
    normalizeString(inputPayload.challengeCode)
  ];

  const { chromium } = await import('playwright');
  let releaseLock = null;
  let context = null;

  try {
    const session = await createPersistentContext(chromium, account);
    context = session.context;
    releaseLock = session.releaseLock;
    const page = await context.newPage();

    const signIn = await trySignIn(
      page,
      { ...account, appleId, password },
      inputPayload,
      sensitiveValues
    );
    if (!signIn.ok) {
      return result(signIn.manual ? 'manual_required' : 'failed', signIn.message, {
        errorCode:
          signIn.errorCode ??
          (signIn.manual
            ? 'apple_balance_worker_manual_required'
            : 'apple_balance_worker_sign_in_failed'),
        resultPayload: {
          source: 'apple_account_balance_worker',
          workerStatus: signIn.manual ? 'manual_required' : 'failed',
          applePageEvidence: await buildApplePageEvidence(page, sensitiveValues).catch(() => null)
        }
      });
    }

    const balanceUrl = getBalanceUrl();
    if (!isAppleOfficialUrl(balanceUrl)) {
      return nonOfficialUrlResult('APPLE_BALANCE_WORKER_BALANCE_URL');
    }

    await page.goto(balanceUrl, { waitUntil: 'domcontentloaded', timeout: getTimeoutMs() });
    await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);
    await page.waitForTimeout(800).catch(() => undefined);

    const text = await pageText(page);
    if (isManualChallengeText(text)) {
      return result('manual_required', 'Apple 要求人工验证后才能读取账号余额', {
        errorCode: 'apple_balance_worker_manual_required',
        resultPayload: {
          source: 'apple_account_balance_worker',
          workerStatus: 'manual_required',
          applePageEvidence: await buildApplePageEvidence(page, sensitiveValues)
        }
      });
    }

    if (await isCredentialEntryPage(page)) {
      return result('manual_required', 'Apple 余额页面仍停留在登录页，需重新登录或人工确认', {
        errorCode: 'apple_balance_worker_still_on_sign_in_page',
        resultPayload: {
          source: 'apple_account_balance_worker',
          workerStatus: 'manual_required',
          applePageEvidence: await buildApplePageEvidence(page, sensitiveValues)
        }
      });
    }

    const parsed = await parseBalanceFromPage(page, account);
    if (!parsed) {
      return result(
        'manual_required',
        'Apple 余额页面未稳定返回余额，需要人工确认或更新余额选择器',
        {
          errorCode: 'apple_balance_worker_balance_not_found',
          resultPayload: {
            source: 'apple_account_balance_worker',
            workerStatus: 'manual_required',
            applePageEvidence: await buildApplePageEvidence(page, sensitiveValues)
          }
        }
      );
    }

    const applePageEvidence = await buildSuccessApplePageEvidence(page, sensitiveValues);
    if (!applePageEvidence) {
      return result('failed', 'Apple 账号余额读取无法生成 Apple 官方页面成功证据', {
        errorCode: 'apple_balance_worker_missing_official_success_evidence',
        resultPayload: {
          source: 'apple_account_balance_worker',
          workerStatus: 'failed',
          balance: parsed.balance,
          realTimeBalance: parsed.balance,
          currency: parsed.currency
        }
      });
    }

    return result('success', 'Apple 账号余额读取成功', {
      resultPayload: {
        source: 'apple_account_balance_worker',
        workerStatus: 'success',
        balance: parsed.balance,
        realTimeBalance: parsed.balance,
        currency: parsed.currency,
        applePageEvidence
      }
    });
  } finally {
    if (context) await context.close().catch(() => undefined);
    if (releaseLock) await releaseLock();
  }
}

async function main() {
  const input = normalizeInput(JSON.parse(await readStdin()));
  const output = await queryAppleAccountBalance(input);
  process.stdout.write(JSON.stringify(output));
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : 'Apple 账号余额 Worker 执行失败';
  process.stdout.write(
    JSON.stringify({
      status: 'failed',
      message,
      errorCode: 'apple_balance_worker_failed'
    })
  );
  process.exitCode = 1;
});
