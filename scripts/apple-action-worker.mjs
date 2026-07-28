#!/usr/bin/env node

import crypto from 'node:crypto';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_SIGN_IN_URL = 'https://account.apple.com/sign-in';
const DEFAULT_CHECK_RENEWAL_URL = 'https://account.apple.com/account/manage';
const DEFAULT_SESSION_DIR = '.runtime/apple-action-sessions';
const DEFAULT_TIMEOUT_MS = 60_000;
const SESSION_LOCK_RETRY_MS = 500;
const SUPPORTED_TASK_TYPES = [
  'topup',
  'open_subscription',
  'cancel_subscription',
  'change_phone',
  'change_security',
  'check_renewal'
];
const DESTRUCTIVE_TASK_TYPES = new Set([
  'topup',
  'open_subscription',
  'cancel_subscription',
  'change_phone',
  'change_security'
]);
const ACTION_RECIPE_ENV_KEYS = {
  topup: 'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
  open_subscription: 'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON',
  cancel_subscription: 'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
  change_phone: 'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON',
  change_security: 'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON'
};
const ACTION_CONFIRMATION_FIELDS = {
  topup: 'confirmTopupAutomation',
  open_subscription: 'confirmOpenSubscriptionAutomation',
  cancel_subscription: 'confirmCancelSubscriptionAutomation',
  change_phone: 'confirmChangePhoneAutomation',
  change_security: 'confirmChangeSecurityAutomation'
};
const ALLOWED_RECIPE_STEP_TYPES = new Set([
  'goto',
  'click',
  'fill',
  'select',
  'check',
  'press',
  'wait',
  'wait_for_selector',
  'waitForSelector',
  'wait_for_text',
  'waitForText',
  'assert_selector',
  'assertSelector',
  'assert_text',
  'assertText'
]);
const DEFAULT_RECIPE_STEP_TIMEOUT_MS = 15_000;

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

function normalizeInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value;
}

function normalizeObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value;
}

function normalizeStringList(value) {
  if (value === undefined || value === null) return [];
  if (typeof value === 'string') return normalizeString(value) ? [value.trim()] : [];
  if (!Array.isArray(value)) return [];
  return value.map((item) => normalizeString(item)).filter(Boolean);
}

function isTruthy(value) {
  if (value === true) return true;
  if (typeof value !== 'string') return false;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function hashText(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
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

function getTimeoutMs() {
  const value = Number(process.env.APPLE_ACTION_WORKER_BROWSER_TIMEOUT_MS);
  return Number.isInteger(value) && value >= 5_000 && value <= 600_000 ? value : DEFAULT_TIMEOUT_MS;
}

function getSignInUrl() {
  return (
    normalizeString(process.env.APPLE_ACTION_WORKER_SIGN_IN_URL) ||
    normalizeString(process.env.APPLE_WEB_CHECK_SIGN_IN_URL) ||
    DEFAULT_SIGN_IN_URL
  );
}

function getCheckRenewalUrl() {
  return (
    normalizeString(process.env.APPLE_ACTION_WORKER_CHECK_RENEWAL_URL) || DEFAULT_CHECK_RENEWAL_URL
  );
}

function getSessionRoot() {
  return normalizeString(process.env.APPLE_ACTION_WORKER_SESSION_DIR) || DEFAULT_SESSION_DIR;
}

function getProxy() {
  const server =
    normalizeString(process.env.APPLE_ACTION_WORKER_PROXY_SERVER) ||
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
    errorCode: 'apple_action_worker_non_official_url',
    resultPayload: {
      source: 'apple_action_worker',
      workerStatus: 'failed',
      configuredUrlName: envKey
    }
  });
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
        const timeout = new Error('Apple 动作执行账号登录态正在被另一个批次使用，请稍后重试');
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
      headless: process.env.APPLE_ACTION_WORKER_HEADLESS !== 'false',
      proxy: getProxy(),
      locale: process.env.APPLE_ACTION_WORKER_LOCALE || 'en-US',
      timezoneId: process.env.APPLE_ACTION_WORKER_TIMEZONE || 'America/Los_Angeles'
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

async function trySignIn(page, account, inputPayload) {
  const signInUrl = getSignInUrl();
  if (!isAppleOfficialUrl(signInUrl)) {
    return {
      ok: false,
      message: 'APPLE_ACTION_WORKER_SIGN_IN_URL 必须指向 Apple 官方 HTTPS 页面',
      errorCode: 'apple_action_worker_non_official_url'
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
      ? { ok: false, manual: true, message: 'Apple 要求人工验证后才能执行官网动作' }
      : { ok: false, message: 'Apple 登录页密码输入框无法识别，需要更新动作 Worker' };
  }

  await passwordInput.fill(account.password);
  await clickButtonByText(page, /sign in|continue|next|登录|继续/i);
  await clickFirst(page, ['button[type="submit"]', '#sign-in']);
  await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);

  let text = await pageText(page);
  if (isPasswordErrorText(text)) {
    return { ok: false, message: 'Apple ID 或密码错误，无法执行官网动作' };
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

async function buildApplePageEvidence(page, taskType, sensitiveValues, resultState = 'reviewed') {
  const text = await pageText(page);
  return {
    actionType: taskType,
    pageUrl: normalizeAppleUrl(page.url()),
    pageTitle: redact(await page.title().catch(() => 'Apple Account'), sensitiveValues),
    completedAt: new Date().toISOString(),
    evidenceSummary: summarize(text, sensitiveValues),
    resultState
  };
}

async function buildSuccessApplePageEvidence(page, taskType, sensitiveValues) {
  const evidence = await buildApplePageEvidence(page, taskType, sensitiveValues, 'completed');
  return evidence.pageUrl ? evidence : null;
}

function result(status, message, extra = {}) {
  return {
    status,
    message,
    ...extra
  };
}

function contractCheckResult(input) {
  const taskType = getTaskType(input);
  return result('manual_required', 'Apple 动作 Worker 合同检查通过；合成任务不登录 Apple', {
    errorCode: 'apple_action_worker_contract_check_only',
    resultPayload: {
      source: 'apple_action_worker',
      workerStatus: 'manual_required',
      receivedTaskType: taskType,
      supportedTaskTypes: SUPPORTED_TASK_TYPES,
      destructiveActionsRequireOperator: true,
      contractCheck: true
    }
  });
}

function getTaskType(input) {
  const taskType = normalizeString(input.taskType);
  return SUPPORTED_TASK_TYPES.includes(taskType) ? taskType : 'check_renewal';
}

function getExpectedRenewalText(inputPayload) {
  return normalizeString(
    inputPayload.expectedRenewalText ??
      inputPayload.expectedSubscriptionText ??
      inputPayload.expectedPageText
  );
}

async function selectorIsVisible(page, selector) {
  if (!selector) return false;
  return page
    .locator(selector)
    .first()
    .isVisible()
    .catch(() => false);
}

async function checkRenewal(page, taskType, inputPayload, sensitiveValues) {
  const renewalUrl = getCheckRenewalUrl();
  if (!isAppleOfficialUrl(renewalUrl)) {
    return nonOfficialUrlResult('APPLE_ACTION_WORKER_CHECK_RENEWAL_URL');
  }

  await page.goto(renewalUrl, {
    waitUntil: 'domcontentloaded',
    timeout: getTimeoutMs()
  });
  await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);
  await page.waitForTimeout(800).catch(() => undefined);

  const text = await pageText(page);
  if (isManualChallengeText(text)) {
    return result('manual_required', 'Apple 要求人工验证后才能检查续费状态', {
      errorCode: 'apple_action_worker_manual_required',
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'manual_required',
        applePageEvidence: await buildApplePageEvidence(
          page,
          taskType,
          sensitiveValues,
          'manual_required'
        )
      }
    });
  }

  if (await isCredentialEntryPage(page)) {
    return result('manual_required', 'Apple 续费页面仍停留在登录页，需重新登录或人工确认', {
      errorCode: 'apple_action_worker_still_on_sign_in_page',
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'manual_required',
        applePageEvidence: await buildApplePageEvidence(
          page,
          taskType,
          sensitiveValues,
          'sign_in_required'
        )
      }
    });
  }

  const successSelector = normalizeString(
    process.env.APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR
  );
  const expectedText = getExpectedRenewalText(inputPayload);
  const selectorMatched = await selectorIsVisible(page, successSelector);
  const expectedTextMatched = expectedText ? text.includes(expectedText) : false;

  if (!selectorMatched && !expectedTextMatched) {
    return result(
      'manual_required',
      'Apple 续费页面已打开，但未命中明确验收选择器或期望文本，需人工确认',
      {
        errorCode: 'apple_action_worker_check_renewal_not_verified',
        resultPayload: {
          source: 'apple_action_worker',
          workerStatus: 'manual_required',
          selectorConfigured: Boolean(successSelector),
          expectedTextConfigured: Boolean(expectedText),
          applePageEvidence: await buildApplePageEvidence(
            page,
            taskType,
            sensitiveValues,
            'needs_operator_confirmation'
          )
        }
      }
    );
  }

  const applePageEvidence = await buildSuccessApplePageEvidence(page, taskType, sensitiveValues);
  if (!applePageEvidence) {
    return result('failed', 'Apple 续费状态检查无法生成 Apple 官方页面成功证据', {
      errorCode: 'apple_action_worker_missing_official_success_evidence',
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'failed',
        selectorMatched,
        expectedTextMatched
      }
    });
  }

  return result('success', 'Apple 续费状态检查已通过官网页面证据校验', {
    resultPayload: {
      source: 'apple_action_worker',
      workerStatus: 'success',
      selectorMatched,
      expectedTextMatched,
      applePageEvidence
    }
  });
}

function getActionRecipeEnvKey(taskType) {
  return ACTION_RECIPE_ENV_KEYS[taskType] || null;
}

function getActionConfirmationField(taskType, recipe) {
  return normalizeString(recipe?.confirmationField) || ACTION_CONFIRMATION_FIELDS[taskType] || null;
}

function getRecipeStartUrl(recipe) {
  return normalizeString(recipe.startUrl) || normalizeString(recipe.url);
}

function getRecipeSteps(recipe) {
  return Array.isArray(recipe.steps) ? recipe.steps : [];
}

function getRecipeSuccessSelectors(recipe) {
  return [
    ...normalizeStringList(recipe.successSelectors),
    ...normalizeStringList(recipe.successSelector)
  ];
}

function getRecipeSuccessTexts(recipe) {
  return [...normalizeStringList(recipe.successTexts), ...normalizeStringList(recipe.successText)];
}

function getRecipeSuccessTextPaths(recipe) {
  return [
    ...normalizeStringList(recipe.successTextFrom),
    ...normalizeStringList(recipe.successTextsFrom)
  ];
}

function getRecipeStepTimeoutMs(step) {
  const value = Number(step.timeoutMs);
  if (!Number.isInteger(value)) return DEFAULT_RECIPE_STEP_TIMEOUT_MS;
  return Math.min(Math.max(value, 500), getTimeoutMs());
}

function getRecipeFingerprint(rawRecipe) {
  return `sha256:${hashText(rawRecipe)}`;
}

function readActionRecipe(taskType) {
  const envKey = getActionRecipeEnvKey(taskType);
  if (!envKey) return { envKey: null, recipe: null, rawRecipe: null, errorMessage: null };
  const rawRecipe = normalizeString(process.env[envKey]);
  if (!rawRecipe) return { envKey, recipe: null, rawRecipe: null, errorMessage: null };

  try {
    const recipe = normalizeObject(JSON.parse(rawRecipe));
    if (!recipe) {
      return { envKey, recipe: null, rawRecipe, errorMessage: `${envKey} 必须是 JSON object` };
    }
    const errors = validateActionRecipe(taskType, recipe);
    return {
      envKey,
      recipe: errors.length ? null : recipe,
      rawRecipe,
      errorMessage: errors.length ? `${envKey} 配置无效：${errors.join('；')}` : null
    };
  } catch (error) {
    return {
      envKey,
      recipe: null,
      rawRecipe,
      errorMessage:
        error instanceof Error ? `${envKey} 不是有效 JSON：${error.message}` : `${envKey} 无效`
    };
  }
}

function validateActionRecipe(taskType, recipe) {
  const errors = [];
  const startUrl = getRecipeStartUrl(recipe);
  if (!startUrl) errors.push('startUrl 必填');
  if (startUrl && !isAppleOfficialUrl(startUrl)) {
    errors.push('startUrl 必须指向 Apple 官方 HTTPS 页面');
  }

  const steps = getRecipeSteps(recipe);
  if (!steps.length) errors.push('steps 至少需要 1 个真实页面步骤');
  for (const [index, rawStep] of steps.entries()) {
    const step = normalizeObject(rawStep);
    if (!step) {
      errors.push(`steps[${index}] 必须是 object`);
      continue;
    }
    const type = normalizeString(step.type);
    if (!type || !ALLOWED_RECIPE_STEP_TYPES.has(type)) {
      errors.push(`steps[${index}].type 不支持`);
    }
    if (type === 'goto') {
      const stepUrl = normalizeString(step.url);
      if (!stepUrl || !isAppleOfficialUrl(stepUrl)) {
        errors.push(`steps[${index}].url 必须指向 Apple 官方 HTTPS 页面`);
      }
    }
    if (
      [
        'click',
        'fill',
        'select',
        'check',
        'press',
        'wait_for_selector',
        'waitForSelector',
        'assert_selector',
        'assertSelector'
      ].includes(type) &&
      !normalizeString(step.selector)
    ) {
      errors.push(`steps[${index}].selector 必填`);
    }
    if (
      ['fill', 'select'].includes(type) &&
      !normalizeString(step.value) &&
      !normalizeString(step.valueFrom)
    ) {
      errors.push(`steps[${index}].value 或 valueFrom 必填`);
    }
    if (type === 'press' && !normalizeString(step.key)) {
      errors.push(`steps[${index}].key 必填`);
    }
    if (
      ['wait_for_text', 'waitForText', 'assert_text', 'assertText'].includes(type) &&
      !normalizeString(step.text) &&
      !normalizeString(step.textFrom)
    ) {
      errors.push(`steps[${index}].text 或 textFrom 必填`);
    }
  }

  if (
    !getRecipeSuccessSelectors(recipe).length &&
    !getRecipeSuccessTexts(recipe).length &&
    !getRecipeSuccessTextPaths(recipe).length
  ) {
    errors.push('必须配置 successSelectors、successTexts 或 successTextFrom 作为成功断言');
  }

  const confirmationField = getActionConfirmationField(taskType, recipe);
  if (!confirmationField) errors.push('confirmationField 必填');

  return errors;
}

function getRecipeContext(input, account, inputPayload) {
  return {
    inputPayload,
    refs: normalizeObject(input.refs) ?? {},
    appleAccount: {
      id: account.id,
      appleId: account.appleId,
      region: account.region,
      currency: account.currency,
      currentBalance: account.currentBalance,
      status: account.status
    },
    operator: normalizeObject(input.operator) ?? {}
  };
}

function getValueAtPath(source, pathValue) {
  const pathParts = String(pathValue || '')
    .split('.')
    .map((part) => part.trim())
    .filter(Boolean);
  if (!pathParts.length) return undefined;

  let value = source;
  for (const part of pathParts) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    value = value[part];
  }
  return value;
}

function resolveRecipeValue(step, context, fieldName = 'value') {
  const direct = normalizeString(step[fieldName]);
  if (direct !== null) return direct;

  const pathValue = normalizeString(step[`${fieldName}From`]) || normalizeString(step.valueFrom);
  if (!pathValue) return null;
  const normalizedPath = pathValue.includes('.') ? pathValue : `inputPayload.${pathValue}`;
  const value = getValueAtPath(context, normalizedPath);
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? value : String(value);
}

async function waitForText(page, expectedText, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    const text = await pageText(page);
    if (text.includes(expectedText)) return true;
    await sleep(250);
  }
  return false;
}

async function executeActionRecipeStep(page, step, context) {
  const type = normalizeString(step.type);
  const timeoutMs = getRecipeStepTimeoutMs(step);

  if (type === 'goto') {
    const url = normalizeString(step.url);
    if (!url || !isAppleOfficialUrl(url)) throw new Error('配方步骤 URL 必须是 Apple 官方页面');
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: getTimeoutMs() });
    await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);
    return;
  }

  if (type === 'wait') {
    const waitMs = Math.min(Math.max(Number(step.ms) || 500, 100), getTimeoutMs());
    await page.waitForTimeout(waitMs);
    return;
  }

  if (
    type === 'wait_for_text' ||
    type === 'waitForText' ||
    type === 'assert_text' ||
    type === 'assertText'
  ) {
    const expectedText = resolveRecipeValue(step, context, 'text');
    if (!expectedText) throw new Error('配方文本断言缺少 text/textFrom');
    const matched = await waitForText(page, expectedText, timeoutMs);
    if (!matched) throw new Error('配方文本断言未命中');
    return;
  }

  const selector = normalizeString(step.selector);
  if (!selector) throw new Error('配方步骤缺少 selector');
  const locator = page.locator(selector).first();

  if (
    type === 'wait_for_selector' ||
    type === 'waitForSelector' ||
    type === 'assert_selector' ||
    type === 'assertSelector'
  ) {
    await locator.waitFor({ state: 'visible', timeout: timeoutMs });
    return;
  }

  if (type === 'click') {
    await locator.click({ timeout: timeoutMs });
    return;
  }

  if (type === 'fill') {
    const value = resolveRecipeValue(step, context);
    if (value === null) throw new Error('配方填写步骤缺少 value/valueFrom');
    await locator.fill(value, { timeout: timeoutMs });
    return;
  }

  if (type === 'select') {
    const value = resolveRecipeValue(step, context);
    if (value === null) throw new Error('配方选择步骤缺少 value/valueFrom');
    await locator.selectOption(value, { timeout: timeoutMs });
    return;
  }

  if (type === 'check') {
    await locator.check({ timeout: timeoutMs });
    return;
  }

  if (type === 'press') {
    const key = normalizeString(step.key);
    if (!key) throw new Error('配方按键步骤缺少 key');
    await locator.press(key, { timeout: timeoutMs });
    return;
  }

  throw new Error(`不支持的配方步骤：${type}`);
}

async function executeActionRecipeSteps(page, recipe, context) {
  const stepSummaries = [];
  for (const [index, rawStep] of getRecipeSteps(recipe).entries()) {
    const step = normalizeObject(rawStep);
    if (!step) throw new Error(`配方步骤 ${index + 1} 无效`);
    const type = normalizeString(step.type) || 'unknown';
    try {
      await executeActionRecipeStep(page, step, context);
      stepSummaries.push({ index: index + 1, type, status: 'success' });
    } catch (error) {
      if (step.optional === true) {
        stepSummaries.push({ index: index + 1, type, status: 'skipped_optional' });
        continue;
      }
      const message = error instanceof Error ? error.message : '配方步骤执行失败';
      stepSummaries.push({ index: index + 1, type, status: 'failed', message });
      const stepError = new Error(`配方步骤 ${index + 1}（${type}）失败：${message}`);
      stepError.stepSummaries = stepSummaries;
      throw stepError;
    }
  }
  return stepSummaries;
}

async function collectRecipeSuccessMatches(page, recipe, context) {
  const matches = [];
  for (const selector of getRecipeSuccessSelectors(recipe)) {
    if (await selectorIsVisible(page, selector)) {
      matches.push({ type: 'selector', value: selector });
    }
  }

  const expectedTexts = [...getRecipeSuccessTexts(recipe)];
  for (const pathValue of getRecipeSuccessTextPaths(recipe)) {
    const normalizedPath = pathValue.includes('.') ? pathValue : `inputPayload.${pathValue}`;
    const value = getValueAtPath(context, normalizedPath);
    const text = normalizeString(value);
    if (text) expectedTexts.push(text);
  }

  const text = await pageText(page);
  for (const expectedText of expectedTexts) {
    if (text.includes(expectedText)) {
      matches.push({ type: 'text', valueHash: hashText(expectedText).slice(0, 16) });
    }
  }
  return matches;
}

async function executeConfiguredActionRecipe(
  page,
  taskType,
  input,
  account,
  inputPayload,
  sensitiveValues,
  recipeInfo
) {
  const { envKey, recipe, rawRecipe } = recipeInfo;
  const recipeFingerprint = getRecipeFingerprint(rawRecipe);
  const startUrl = getRecipeStartUrl(recipe);
  const context = getRecipeContext(input, account, inputPayload);

  await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: getTimeoutMs() });
  await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);
  await page.waitForTimeout(500).catch(() => undefined);

  if (isManualChallengeText(await pageText(page))) {
    return result('manual_required', 'Apple 要求人工验证后才能执行动作配方', {
      errorCode: 'apple_action_worker_manual_required',
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'manual_required',
        receivedTaskType: taskType,
        recipeEnvKey: envKey,
        recipeFingerprint,
        applePageEvidence: await buildApplePageEvidence(
          page,
          taskType,
          sensitiveValues,
          'manual_required'
        )
      }
    });
  }

  if (await isCredentialEntryPage(page)) {
    return result('manual_required', 'Apple 动作页面仍停留在登录页，需重新登录或人工确认', {
      errorCode: 'apple_action_worker_still_on_sign_in_page',
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'manual_required',
        receivedTaskType: taskType,
        recipeEnvKey: envKey,
        recipeFingerprint,
        applePageEvidence: await buildApplePageEvidence(
          page,
          taskType,
          sensitiveValues,
          'sign_in_required'
        )
      }
    });
  }

  let stepSummaries = [];
  try {
    stepSummaries = await executeActionRecipeSteps(page, recipe, context);
  } catch (error) {
    return result('manual_required', error instanceof Error ? error.message : '动作配方执行失败', {
      errorCode: 'apple_action_worker_recipe_step_failed',
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'manual_required',
        receivedTaskType: taskType,
        recipeEnvKey: envKey,
        recipeFingerprint,
        stepSummaries: error?.stepSummaries ?? stepSummaries,
        applePageEvidence: await buildApplePageEvidence(
          page,
          taskType,
          sensitiveValues,
          'needs_operator_confirmation'
        ).catch(() => null)
      }
    });
  }

  await page.waitForLoadState('networkidle', { timeout: getTimeoutMs() }).catch(() => undefined);
  await page.waitForTimeout(500).catch(() => undefined);

  const successMatches = await collectRecipeSuccessMatches(page, recipe, context);
  if (!successMatches.length) {
    return result('manual_required', '动作配方已执行，但未命中成功断言，需人工确认', {
      errorCode: 'apple_action_worker_recipe_success_not_verified',
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'manual_required',
        receivedTaskType: taskType,
        recipeEnvKey: envKey,
        recipeFingerprint,
        stepSummaries,
        applePageEvidence: await buildApplePageEvidence(
          page,
          taskType,
          sensitiveValues,
          'needs_operator_confirmation'
        )
      }
    });
  }

  const applePageEvidence = await buildSuccessApplePageEvidence(page, taskType, sensitiveValues);
  if (!applePageEvidence) {
    return result('failed', 'Apple 动作配方无法生成 Apple 官方页面成功证据', {
      errorCode: 'apple_action_worker_missing_official_success_evidence',
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'failed',
        receivedTaskType: taskType,
        recipeEnvKey: envKey,
        recipeFingerprint,
        stepSummaries,
        successMatches
      }
    });
  }

  return result('success', 'Apple 动作配方已执行并通过官网页面证据校验', {
    resultPayload: {
      source: 'apple_action_worker',
      workerStatus: 'success',
      receivedTaskType: taskType,
      recipeEnvKey: envKey,
      recipeFingerprint,
      stepSummaries,
      successMatches,
      applePageEvidence
    }
  });
}

function buildManualDestructiveResult(taskType) {
  const envKey = getActionRecipeEnvKey(taskType);
  return result(
    'manual_required',
    '该内置 Worker 未配置动作配方，默认不执行 Apple 破坏性或改资料动作',
    {
      errorCode: 'apple_action_worker_recipe_required',
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'manual_required',
        receivedTaskType: taskType,
        supportedTaskTypes: SUPPORTED_TASK_TYPES,
        destructiveActionsRequireOperator: true,
        recipeEnvKey: envKey
      }
    }
  );
}

async function runAppleAction(input) {
  if (input.contractCheck === true || process.env.APPLE_ACTION_WORKER_CONTRACT_CHECK === 'true') {
    return contractCheckResult(input);
  }

  const taskType = getTaskType(input);
  const account = getAccount(input);
  const inputPayload = getInputPayload(input);

  let actionRecipeInfo = null;
  if (DESTRUCTIVE_TASK_TYPES.has(taskType)) {
    const recipeInfo = readActionRecipe(taskType);
    if (recipeInfo.errorMessage) {
      return result('failed', recipeInfo.errorMessage, {
        errorCode: 'apple_action_worker_recipe_invalid',
        resultPayload: {
          source: 'apple_action_worker',
          workerStatus: 'failed',
          receivedTaskType: taskType,
          recipeEnvKey: recipeInfo.envKey
        }
      });
    }
    if (!recipeInfo.recipe) {
      return buildManualDestructiveResult(taskType);
    }
    if (!isTruthy(process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES)) {
      return result(
        'manual_required',
        '已配置 Apple 动作配方，但未开启 APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true，已转人工',
        {
          errorCode: 'apple_action_worker_destructive_recipes_disabled',
          resultPayload: {
            source: 'apple_action_worker',
            workerStatus: 'manual_required',
            receivedTaskType: taskType,
            recipeEnvKey: recipeInfo.envKey,
            recipeFingerprint: getRecipeFingerprint(recipeInfo.rawRecipe),
            destructiveActionsRequireOperator: true
          }
        }
      );
    }
    const confirmationField = getActionConfirmationField(taskType, recipeInfo.recipe);
    if (!confirmationField || !isTruthy(inputPayload[confirmationField])) {
      return result(
        'manual_required',
        `Apple 动作配方需要本次任务 inputPayload.${confirmationField}=true 才能执行`,
        {
          errorCode: 'apple_action_worker_recipe_confirmation_required',
          resultPayload: {
            source: 'apple_action_worker',
            workerStatus: 'manual_required',
            receivedTaskType: taskType,
            recipeEnvKey: recipeInfo.envKey,
            recipeFingerprint: getRecipeFingerprint(recipeInfo.rawRecipe),
            confirmationField,
            destructiveActionsRequireOperator: true
          }
        }
      );
    }
    actionRecipeInfo = recipeInfo;
  }

  const appleId = normalizeString(account.appleId);
  const password = normalizeString(account.password);
  if (!appleId || !password) {
    return result('manual_required', 'Apple 动作 Worker 缺少 Apple ID 或密码', {
      errorCode: 'apple_action_worker_missing_credentials'
    });
  }
  if (!isAppleOfficialUrl(getSignInUrl())) {
    return nonOfficialUrlResult('APPLE_ACTION_WORKER_SIGN_IN_URL');
  }
  if (!isAppleOfficialUrl(getCheckRenewalUrl())) {
    return nonOfficialUrlResult('APPLE_ACTION_WORKER_CHECK_RENEWAL_URL');
  }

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

    const signIn = await trySignIn(page, { ...account, appleId, password }, inputPayload);
    if (!signIn.ok) {
      return result(signIn.manual ? 'manual_required' : 'failed', signIn.message, {
        errorCode:
          signIn.errorCode ??
          (signIn.manual
            ? 'apple_action_worker_manual_required'
            : 'apple_action_worker_sign_in_failed'),
        resultPayload: {
          source: 'apple_action_worker',
          workerStatus: signIn.manual ? 'manual_required' : 'failed',
          receivedTaskType: taskType,
          applePageEvidence: await buildApplePageEvidence(
            page,
            taskType,
            sensitiveValues,
            signIn.manual ? 'manual_required' : 'failed'
          ).catch(() => null)
        }
      });
    }

    if (actionRecipeInfo) {
      return executeConfiguredActionRecipe(
        page,
        taskType,
        input,
        { ...account, appleId, password },
        inputPayload,
        sensitiveValues,
        actionRecipeInfo
      );
    }

    return checkRenewal(page, taskType, inputPayload, sensitiveValues);
  } finally {
    if (context) await context.close().catch(() => undefined);
    if (releaseLock) await releaseLock();
  }
}

async function main() {
  const input = normalizeInput(JSON.parse(await readStdin()));
  const output = await runAppleAction(input);
  process.stdout.write(JSON.stringify(output));
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : 'Apple 动作 Worker 执行失败';
  process.stdout.write(
    JSON.stringify({
      status: 'failed',
      message,
      errorCode: 'apple_action_worker_failed'
    })
  );
  process.exitCode = 1;
});
