import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { AutomationTask } from '@prisma/client';
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Page } from 'playwright';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { AppleAutomationTasksService } from './apple-automation-tasks.service';

const DEFAULT_WEB_CHECK_INTERVAL_MS = 60_000;
const DEFAULT_WEB_CHECK_BATCH_SIZE = 3;
const DEFAULT_WEB_CHECK_TIMEOUT_MS = 45_000;
const DEFAULT_IP_CHECK_URLS = [
  'https://ipapi.co/json/',
  'https://ipwho.is/',
  'https://api.country.is/'
];

interface AppleWebCheckExecutionPlan {
  countryCode: string;
  accountRegion: string;
  exitCountry: string;
  locale: string;
  timezone: string;
  appleAccountSignInUrl: string;
}

interface AppleWebManualInput {
  inputType: 'verification_code' | 'captcha' | 'device_confirmation' | 'note';
  value: string;
}

type AppleWebCheckResultStatus =
  | 'normal'
  | 'need_verify'
  | 'locked'
  | 'password_error'
  | 'risk'
  | 'unknown';

interface AppleWebCheckResolvedResult {
  resultStatus: AppleWebCheckResultStatus;
  taskStatus: 'success' | 'need_review';
  message: string;
  errorCode?: string | null;
  applePageEvidence?: AppleWebPageEvidence;
}

interface AppleWebPageEvidence {
  pageUrl: string | null;
  pageTitle: string | null;
  pageSummary: string;
}

@Injectable()
export class AppleWebCheckWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppleWebCheckWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly automationTasksService: AppleAutomationTasksService,
    private readonly fieldEncryptionService: FieldEncryptionService
  ) {}

  onModuleInit() {
    if (!this.isWorkerEnabled()) return;

    const intervalMs = this.getIntervalMs();
    this.timer = setInterval(() => {
      void this.runOnce();
    }, intervalMs);

    if (this.shouldRunOnStartup()) {
      void this.runOnce();
    }

    this.logger.log(`Apple web check worker enabled, interval=${intervalMs}ms`);
  }

  onModuleDestroy() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private isWorkerEnabled() {
    return process.env.APPLE_WEB_CHECK_WORKER_ENABLED !== 'false';
  }

  private shouldRunOnStartup() {
    return process.env.APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP !== 'false';
  }

  private async runOnce() {
    if (this.running) return;
    this.running = true;

    try {
      const tasks = await this.prisma.automationTask.findMany({
        where: {
          taskType: 'check_status',
          status: 'queued',
          manualRequired: false,
          appleAccountId: { not: null }
        },
        orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
        take: this.getBatchSize()
      });

      for (const task of tasks) {
        await this.runTask(task).catch((error) => {
          this.logger.error(
            error instanceof Error ? error.message : `Apple web check task ${task.id} failed`
          );
        });
      }
    } finally {
      this.running = false;
    }
  }

  private async runTask(task: AutomationTask) {
    const locked = await this.prisma.automationTask.updateMany({
      where: { id: task.id, status: 'queued' },
      data: {
        status: 'running',
        startedAt: new Date(),
        errorCode: null,
        errorMessage: null
      }
    });

    if (locked.count !== 1) return;

    let manualInputForAttempt: AppleWebManualInput | null = null;
    let sensitiveValues: string[] = [];

    try {
      const plan = this.getExecutionPlan(task);
      const account = await this.prisma.appleAccount.findFirst({
        where: { id: task.appleAccountId ?? '', deletedAt: null },
        select: {
          id: true,
          appleId: true,
          passwordEncrypted: true
        }
      });

      if (!account) {
        await this.automationTasksService.markManual(task.id, {
          reason: 'Apple ID 不存在或已删除，无法执行官网检查'
        });
        return;
      }

      const password = this.fieldEncryptionService.decrypt(account.passwordEncrypted);
      sensitiveValues = [account.appleId, password].filter(
        (value): value is string => typeof value === 'string' && value.length > 0
      );
      if (!password) {
        await this.automationTasksService.markManual(task.id, {
          reason: 'Apple ID 未保存密码，无法执行官网检查'
        });
        return;
      }

      const gatewayContext = await this.automationTasksService.webCheckGateways(task.id);
      if (!gatewayContext.gatewayConfigured) {
        await this.automationTasksService.markManual(task.id, {
          reason: `缺少 ${plan.countryCode} 出口节点配置`
        });
        return;
      }

      const candidates = gatewayContext.candidates.filter(
        (candidate) =>
          candidate.countryCode === plan.countryCode && candidate.status !== 'unavailable'
      );
      const runnableCandidates = candidates.length
        ? candidates
        : gatewayContext.fallbackGatewayProfileCode
          ? [
              {
                id: gatewayContext.fallbackGatewayProfileCode,
                name: gatewayContext.fallbackGatewayProfileCode,
                countryCode: plan.countryCode,
                status: 'unknown' as const,
                protocol: null,
                hasEncryptedConfig: false,
                latencyMs: null,
                lastCheckedAt: null,
                failureReason: null
              }
            ]
          : [];

      if (!runnableCandidates.length) {
        await this.automationTasksService.markManual(task.id, {
          reason: `没有可用的 ${plan.countryCode} 出口节点候选`
        });
        return;
      }

      for (const candidate of runnableCandidates) {
        const switched = await this.switchSingBoxSelector(candidate.id);
        if (!switched) {
          await this.automationTasksService.recordWebCheckGatewayAttempt(task.id, {
            nodeId: candidate.id,
            status: 'failed',
            failureReason: 'sing-box selector 切换失败'
          });
          continue;
        }

        manualInputForAttempt = this.getManualInput(task);
        const attempt = await this.runWithBrowser({
          taskId: task.id,
          appleId: account.appleId,
          password,
          plan,
          nodeId: candidate.id,
          manualInput: manualInputForAttempt
        });
        manualInputForAttempt = null;

        if (attempt.completed) return;
      }
    } catch (error) {
      if (manualInputForAttempt) {
        await this.clearManualInputAfterAttempt({
          taskId: task.id,
          manualInput: manualInputForAttempt
        });
      }
      await this.writeWorkerRuntimeFailure(task, error, sensitiveValues);
    }
  }

  private async runWithBrowser(input: {
    taskId: string;
    appleId: string;
    password: string;
    plan: AppleWebCheckExecutionPlan;
    nodeId: string;
    manualInput: AppleWebManualInput | null;
  }) {
    const { chromium } = await import('playwright');
    const timeoutMs = this.getTimeoutMs();
    const workerConfigFingerprint = this.getAppleWebWorkerConfigFingerprint();
    const sessionDir = await this.prepareSessionDir(input.appleId, input.plan.countryCode);
    const context = await chromium.launchPersistentContext(sessionDir, {
      headless: process.env.APPLE_WEB_CHECK_HEADLESS !== 'false',
      proxy: this.getPlaywrightProxy(),
      locale: input.plan.locale,
      timezoneId: input.plan.timezone
    });

    try {
      const page = context.pages()[0] ?? (await context.newPage());
      page.setDefaultTimeout(timeoutMs);

      const exitCheck = await this.checkExitCountry(page, input.plan.countryCode);
      const attemptResult = await this.automationTasksService.recordWebCheckGatewayAttempt(
        input.taskId,
        {
          nodeId: input.nodeId,
          status: exitCheck.matched ? 'success' : 'failed',
          exitIp: exitCheck.ip,
          exitCountry: exitCheck.countryCode,
          latencyMs: exitCheck.latencyMs,
          failureReason: exitCheck.matched
            ? null
            : `出口国家不匹配：期望 ${input.plan.countryCode}，实际 ${
                exitCheck.countryCode ?? 'UNKNOWN'
              }`
        }
      );

      if (!exitCheck.matched) {
        return { completed: attemptResult.remainingCandidateIds.length === 0 };
      }

      const result = await this.checkAppleAccountStatus(page, input);
      await this.clearManualInputAfterAttempt(input);
      if ('manualReason' in result) {
        await this.automationTasksService.markManual(input.taskId, {
          reason: result.manualReason
        });
        return { completed: true };
      }

      await this.automationTasksService.writeResult(input.taskId, {
        status: result.taskStatus,
        resultPayload: {
          resultStatus: result.resultStatus,
          message: result.message,
          source: 'apple_web_worker',
          workerStatus: result.taskStatus === 'success' ? 'success' : 'need_review',
          workerConfigFingerprint,
          adapterVersion: process.env.APPLE_WEB_CHECK_ADAPTER_VERSION || 'apple-web-v1',
          exitCountry: input.plan.countryCode,
          applePageEvidence: result.applePageEvidence ?? null,
          checkedAt: new Date().toISOString()
        },
        errorCode: result.taskStatus === 'success' ? null : result.errorCode,
        errorMessage: result.taskStatus === 'success' ? null : result.message
      });
      return { completed: true };
    } finally {
      await context.close();
    }
  }

  private async checkExitCountry(page: Page, expectedCountry: string) {
    let lastResult: {
      countryCode: string | null;
      ip: string | null;
      latencyMs: number;
      matched: boolean;
    } | null = null;

    for (const url of this.getIpCheckUrls()) {
      const startedAt = Date.now();
      const response = await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => null);
      const text = response ? await response.text() : ((await page.textContent('body')) ?? '{}');
      const data = this.safeJsonParse(text);
      const countryCode = this.getCountryCode(data);
      const result = {
        countryCode,
        ip: this.getNullableString(data.ip),
        latencyMs: Date.now() - startedAt,
        matched: countryCode === expectedCountry
      };
      lastResult = result;

      if (countryCode) return result;
    }

    return (
      lastResult ?? {
        countryCode: null,
        ip: null,
        latencyMs: 0,
        matched: false
      }
    );
  }

  private async checkAppleAccountStatus(
    page: Page,
    input: {
      appleId: string;
      password: string;
      plan: AppleWebCheckExecutionPlan;
      manualInput: AppleWebManualInput | null;
    }
  ): Promise<AppleWebCheckResolvedResult | { manualReason: string }> {
    await page.goto(input.plan.appleAccountSignInUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const emailInput = await this.findFirstVisibleLocator(page, [
      'input[type="email"]',
      'input[name="accountName"]',
      '#account_name_text_field',
      'input[id*="account"]'
    ]);

    if (!emailInput) {
      return { manualReason: 'Apple 登录页账号输入框无法识别，需要更新 Worker adapter' };
    }

    await emailInput.fill(input.appleId);
    await this.clickFirstVisibleLocator(page, [
      'button[type="submit"]',
      'button:has-text("Continue")',
      'button:has-text("继续")',
      '#sign-in'
    ]);
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const passwordInput = await this.findFirstVisibleLocator(page, [
      'input[type="password"]',
      'input[name="password"]',
      '#password_text_field'
    ]);

    if (!passwordInput) {
      const pageText = await this.getPageText(page);
      if (this.isManualChallengeText(pageText)) {
        return this.withApplePageEvidence(
          page,
          this.resolveVerificationRequired(pageText),
          pageText,
          input.appleId
        );
      }
      return { manualReason: 'Apple 登录页密码输入框无法识别，需要更新 Worker adapter' };
    }

    await passwordInput.fill(input.password);
    await this.clickFirstVisibleLocator(page, [
      'button[type="submit"]',
      'button:has-text("Sign In")',
      'button:has-text("登录")',
      'button:has-text("继续")',
      '#sign-in'
    ]);
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const pageText = await this.getPageText(page);
    if (this.isManualChallengeText(pageText)) {
      const manualInputUsed = await this.trySubmitManualChallengeInput(page, input.manualInput);
      if (manualInputUsed) {
        await page.waitForLoadState('networkidle').catch(() => undefined);
        const nextPageText = await this.getPageText(page);
        if (!this.isManualChallengeText(nextPageText)) {
          return this.withApplePageEvidence(
            page,
            this.resolveSignedInStatus(page, nextPageText),
            nextPageText,
            input.appleId
          );
        }
      }
      return this.withApplePageEvidence(
        page,
        this.resolveVerificationRequired(pageText),
        pageText,
        input.appleId
      );
    }

    return this.withApplePageEvidence(
      page,
      this.resolveSignedInStatus(page, pageText),
      pageText,
      input.appleId
    );
  }

  private resolveSignedInStatus(
    page: Page,
    pageText: string
  ): AppleWebCheckResolvedResult | { manualReason: string } {
    if (this.isPasswordErrorText(pageText)) {
      return {
        resultStatus: 'password_error',
        taskStatus: 'success',
        message: this.summarizeApplePageResult(pageText, 'Apple 官网提示账号或密码错误')
      };
    }
    if (this.isLockedText(pageText)) {
      return {
        resultStatus: 'locked',
        taskStatus: 'success',
        message: this.summarizeApplePageResult(pageText, 'Apple 官网提示账号被锁定、停用或不可用')
      };
    }
    if (this.isRiskText(pageText)) {
      return {
        resultStatus: 'risk',
        taskStatus: 'success',
        message: this.summarizeApplePageResult(pageText, 'Apple 官网提示账号存在安全风险')
      };
    }
    if (this.isManualChallengeText(pageText)) {
      return this.resolveVerificationRequired(pageText);
    }
    if (this.isSignedInAccountPage(page, pageText)) {
      return {
        resultStatus: 'normal',
        taskStatus: 'success',
        message: '已成功登录 Apple Account 官网账号管理页'
      };
    }

    return { manualReason: 'Apple 官网页面结果无法稳定判断，已转人工确认' };
  }

  private resolveVerificationRequired(pageText: string): AppleWebCheckResolvedResult {
    return {
      resultStatus: 'need_verify',
      taskStatus: 'need_review',
      errorCode: 'apple_verification_required',
      message: this.summarizeApplePageResult(
        pageText,
        'Apple 官网要求验证码、设备确认、CAPTCHA 或身份验证'
      )
    };
  }

  private async trySubmitManualChallengeInput(page: Page, manualInput: AppleWebManualInput | null) {
    if (!manualInput || manualInput.inputType === 'note') return false;
    const value = manualInput.value.trim();
    if (!value) return false;

    const multiInputSubmitted = await this.tryFillSegmentedCodeInputs(page, value);
    if (!multiInputSubmitted) {
      const input = await this.findFirstVisibleLocator(page, [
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

    await this.clickFirstVisibleLocator(page, [
      'button[type="submit"]',
      'button:has-text("Verify")',
      'button:has-text("Continue")',
      'button:has-text("验证")',
      'button:has-text("继续")',
      '#sign-in'
    ]);
    return true;
  }

  private async tryFillSegmentedCodeInputs(page: Page, value: string) {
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

  private async switchSingBoxSelector(nodeId: string) {
    const apiUrl = process.env.APPLE_WEB_CHECK_SING_BOX_API_URL;
    const selector = this.getSingBoxSelector();
    if (!apiUrl || !selector) return true;

    try {
      const url = new URL(`/proxies/${encodeURIComponent(selector)}`, apiUrl);
      const secret = this.getNullableString(process.env.APPLE_WEB_CHECK_SING_BOX_API_SECRET);
      const response = await fetch(url, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          ...(secret ? { authorization: `Bearer ${secret}` } : {})
        },
        body: JSON.stringify({ name: nodeId })
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  private getExecutionPlan(
    task: Pick<AutomationTask, 'resultPayload'>
  ): AppleWebCheckExecutionPlan {
    const payload = this.toObject(task.resultPayload);
    const executionPlan = this.toObject(payload?.executionPlan);
    const countryCode = this.normalizeCountry(this.getNullableString(executionPlan?.countryCode));
    const accountRegion = this.normalizeCountry(
      this.getNullableString(executionPlan?.accountRegion)
    );
    const exitCountry = this.normalizeCountry(this.getNullableString(executionPlan?.exitCountry));
    const appleAccountSignInUrl =
      this.getNullableString(executionPlan?.appleAccountSignInUrl) ??
      'https://account.apple.com/sign-in';

    if (!countryCode || !accountRegion || !exitCountry) {
      throw new Error('Apple web check execution plan is missing');
    }
    if (!this.isAppleOfficialHttpsUrl(appleAccountSignInUrl)) {
      throw new Error('APPLE_WEB_CHECK_SIGN_IN_URL 必须指向 Apple 官方 HTTPS 页面');
    }

    return {
      countryCode,
      accountRegion,
      exitCountry,
      locale: this.getNullableString(executionPlan?.locale) ?? 'en-US',
      timezone: this.getNullableString(executionPlan?.timezone) ?? 'UTC',
      appleAccountSignInUrl
    };
  }

  private getPlaywrightProxy() {
    const server = process.env.APPLE_WEB_CHECK_PROXY_SERVER;
    return server ? { server } : undefined;
  }

  private async prepareSessionDir(appleId: string, countryCode: string) {
    const baseDir = resolve(
      process.env.APPLE_WEB_CHECK_SESSION_DIR || '.runtime/apple-web-sessions'
    );
    const normalizedCountry = this.normalizeCountry(countryCode) ?? 'XX';
    const accountHash = createHash('sha256')
      .update(`${normalizedCountry}:${appleId.trim().toLowerCase()}`)
      .digest('hex')
      .slice(0, 32);
    const sessionDir = resolve(baseDir, `${normalizedCountry.toLowerCase()}-${accountHash}`);
    await mkdir(sessionDir, { recursive: true });
    return sessionDir;
  }

  private getManualInput(
    task: Pick<AutomationTask, 'inputPayloadEncrypted'>
  ): AppleWebManualInput | null {
    if (!task.inputPayloadEncrypted) return null;
    const decrypted = this.fieldEncryptionService.decrypt(task.inputPayloadEncrypted);
    if (!decrypted) return null;
    const payload = this.safeJsonParse(decrypted);
    const manualInput = this.toObject(payload.manualInput);
    const inputType = this.getNullableString(manualInput?.inputType);
    const value = this.getNullableString(manualInput?.value);
    const expiresAt = this.getNullableString(manualInput?.expiresAt);
    if (!value) return null;
    if (expiresAt && Date.parse(expiresAt) <= Date.now()) return null;
    if (
      inputType === 'verification_code' ||
      inputType === 'captcha' ||
      inputType === 'device_confirmation' ||
      inputType === 'note'
    ) {
      return { inputType: inputType as AppleWebManualInput['inputType'], value };
    }

    return { inputType: 'verification_code' as const, value };
  }

  private async clearManualInputAfterAttempt(input: {
    taskId: string;
    manualInput: AppleWebManualInput | null;
  }) {
    if (!input.manualInput) return;
    await this.automationTasksService
      .clearManualInput(input.taskId, {
        consumedBy: 'apple_web_worker',
        reason: 'consumed_after_web_check_attempt'
      })
      .catch((error) => {
        this.logger.warn(
          error instanceof Error
            ? `Failed to clear Apple web manual input: ${error.message}`
            : 'Failed to clear Apple web manual input'
        );
      });
  }

  private async writeWorkerRuntimeFailure(
    task: Pick<AutomationTask, 'id'>,
    error: unknown,
    sensitiveValues: string[]
  ) {
    const message = this.sanitizeWorkerErrorMessage(error, sensitiveValues);
    await this.automationTasksService.writeResult(task.id, {
      status: 'failed',
      resultPayload: {
        source: 'apple_web_worker',
        workerStatus: 'failed',
        workerConfigFingerprint: this.getAppleWebWorkerConfigFingerprint(),
        errorStage: 'worker_runtime',
        errorMessage: message,
        checkedAt: new Date().toISOString()
      },
      errorCode: 'apple_web_worker_runtime_error',
      errorMessage: `Apple 官网 Worker 运行失败：${message}`
    });
  }

  private sanitizeWorkerErrorMessage(error: unknown, sensitiveValues: string[]) {
    const raw =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'Apple 官网 Worker 运行异常';
    let message = raw.replace(/https?:\/\/[^\s"'<>]+/gi, (match) => {
      try {
        const url = new URL(match);
        return `${url.origin}${url.pathname}`;
      } catch {
        return match;
      }
    });
    for (const value of sensitiveValues) {
      if (value) message = message.split(value).join('[已脱敏]');
    }
    return message.trim().slice(0, 500) || 'Apple 官网 Worker 运行异常';
  }

  private getIpCheckUrls() {
    const configuredUrl = this.getNullableString(process.env.APPLE_WEB_CHECK_IP_CHECK_URL);
    return Array.from(
      new Set(
        [configuredUrl, ...DEFAULT_IP_CHECK_URLS].filter((url): url is string => Boolean(url))
      )
    );
  }

  private getAppleWebWorkerConfigFingerprint() {
    return `sha256:${createHash('sha256')
      .update(JSON.stringify(this.getAppleWebWorkerConfigFingerprintSource()))
      .digest('hex')}`;
  }

  private getAppleWebWorkerConfigFingerprintSource() {
    const proxyServer = this.getNullableString(process.env.APPLE_WEB_CHECK_PROXY_SERVER);
    const singBoxApiUrl = this.getNullableString(process.env.APPLE_WEB_CHECK_SING_BOX_API_URL);
    const singBoxApiSecret = this.getNullableString(
      process.env.APPLE_WEB_CHECK_SING_BOX_API_SECRET
    );

    return {
      adapterVersion:
        this.getNullableString(process.env.APPLE_WEB_CHECK_ADAPTER_VERSION) ?? 'apple-web-v1',
      headless: process.env.APPLE_WEB_CHECK_HEADLESS !== 'false',
      timeoutMs: this.getTimeoutMs(),
      sessionDir:
        this.getNullableString(process.env.APPLE_WEB_CHECK_SESSION_DIR) ??
        '.runtime/apple-web-sessions',
      proxyServerHash: proxyServer ? this.hashText(proxyServer) : null,
      singBoxApiUrlHash: singBoxApiUrl ? this.hashText(singBoxApiUrl) : null,
      singBoxApiSecretHash: singBoxApiSecret ? this.hashText(singBoxApiSecret) : null,
      singBoxSelector: this.getSingBoxSelector(),
      ipCheckUrls: this.getIpCheckUrls(),
      fallbackGatewayRegions: this.getFallbackGatewayRegions()
    };
  }

  private getSingBoxSelector() {
    return this.getNullableString(process.env.APPLE_WEB_CHECK_SING_BOX_SELECTOR) ?? 'apple-web';
  }

  private getFallbackGatewayRegions() {
    return Array.from(
      new Set(
        (process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS ?? '')
          .split(',')
          .map((item) => item.trim().toUpperCase())
          .filter(Boolean)
      )
    ).sort();
  }

  private hashText(value: string) {
    return createHash('sha256').update(value).digest('hex');
  }

  private async findFirstVisibleLocator(page: Page, selectors: string[]) {
    for (const selector of selectors) {
      for (const frame of page.frames()) {
        const locator = frame.locator(selector).first();
        if ((await locator.count()) > 0 && (await locator.isVisible().catch(() => false))) {
          return locator;
        }
      }
    }
    return null;
  }

  private async clickFirstVisibleLocator(page: Page, selectors: string[]) {
    const locator = await this.findFirstVisibleLocator(page, selectors);
    if (locator) {
      await locator.click().catch(() => undefined);
    }
  }

  private async getPageText(page: Page) {
    const texts = await Promise.all(
      page.frames().map((frame) => frame.textContent('body').catch(() => ''))
    );
    return texts.filter(Boolean).join('\n').toLowerCase();
  }

  private isManualChallengeText(value: string) {
    return this.includesAny(value, [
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

  private isPasswordErrorText(value: string) {
    return this.includesAny(value, [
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

  private isLockedText(value: string) {
    return this.includesAny(value, [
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

  private isRiskText(value: string) {
    return this.includesAny(value, [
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

  private isSignedInAccountPage(page: Page, pageText: string) {
    const urls = page
      .frames()
      .map((frame) => frame.url().toLowerCase())
      .join(' ');
    const onAccountDomain = urls.includes('account.apple.com');
    const stillOnLoginFlow = this.includesAny(urls, [
      '/sign-in',
      '/signin',
      '/auth/',
      '/authorize'
    ]);
    const hasAccountShellText = this.includesAny(pageText, [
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

  private summarizeApplePageResult(pageText: string, fallback: string, appleId?: string) {
    const normalized = this.redactApplePageText(pageText, appleId).replace(/\s+/g, ' ').trim();
    return normalized ? `${fallback}：${normalized.slice(0, 240)}` : fallback;
  }

  private async withApplePageEvidence(
    page: Page,
    result: AppleWebCheckResolvedResult | { manualReason: string },
    pageText: string,
    appleId: string
  ): Promise<AppleWebCheckResolvedResult | { manualReason: string }> {
    if ('manualReason' in result) return result;
    return {
      ...result,
      applePageEvidence: await this.buildApplePageEvidence(page, pageText, appleId)
    };
  }

  private async buildApplePageEvidence(
    page: Page,
    pageText: string,
    appleId: string
  ): Promise<AppleWebPageEvidence> {
    const title = await page.title().catch(() => '');
    return {
      pageUrl: this.redactAppleUrl(page.url(), appleId),
      pageTitle: this.truncateNullable(this.redactApplePageText(title, appleId), 160),
      pageSummary: this.summarizeApplePageResult(pageText, 'Apple 官网页面提示', appleId)
    };
  }

  private redactAppleUrl(value: string | null | undefined, appleId?: string) {
    const raw = this.getNullableString(value);
    if (!raw) return null;

    try {
      const url = new URL(raw);
      if (!this.isAppleOfficialHttpsUrl(url.toString())) return null;
      url.username = '';
      url.password = '';
      url.search = '';
      url.hash = '';
      return this.truncateNullable(this.redactApplePageText(url.toString(), appleId), 220);
    } catch {
      const withoutQuery = raw.split(/[?#]/)[0] ?? raw;
      return this.truncateNullable(this.redactApplePageText(withoutQuery, appleId), 220);
    }
  }

  private isAppleOfficialHttpsUrl(value: string) {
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

  private redactApplePageText(value: string, appleId?: string) {
    const redactedAppleId = appleId
      ? value.replace(new RegExp(this.escapeRegExp(appleId), 'gi'), '[apple-id]')
      : value;
    return redactedAppleId
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[apple-id]')
      .replace(/\b\d{6}\b/g, '[code]')
      .replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]');
  }

  private truncateNullable(value: string | null | undefined, length: number) {
    const normalized = this.getNullableString(value);
    return normalized ? normalized.slice(0, length) : null;
  }

  private escapeRegExp(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private includesAny(value: string, keywords: string[]) {
    return keywords.some((keyword) => value.includes(keyword.toLowerCase()));
  }

  private safeJsonParse(value: string) {
    try {
      return JSON.parse(value) as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  private getCountryCode(data: Record<string, unknown>) {
    return this.normalizeCountry(
      this.getNullableString(data.country_code) ??
        this.getNullableString(data.countryCode) ??
        this.getNullableString(data.country)
    );
  }

  private normalizeCountry(value: string | null | undefined) {
    return (value ?? '').trim().toUpperCase() || null;
  }

  private getNullableString(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private toObject(value: unknown) {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  }

  private getIntervalMs() {
    const value = Number(process.env.APPLE_WEB_CHECK_WORKER_INTERVAL_MS);
    if (!Number.isFinite(value) || value < 30_000) return DEFAULT_WEB_CHECK_INTERVAL_MS;
    return Math.floor(value);
  }

  private getBatchSize() {
    const value = Number(process.env.APPLE_WEB_CHECK_WORKER_MAX_BATCH);
    if (!Number.isInteger(value) || value <= 0 || value > 20) return DEFAULT_WEB_CHECK_BATCH_SIZE;
    return value;
  }

  private getTimeoutMs() {
    const value = Number(process.env.APPLE_WEB_CHECK_TIMEOUT_MS);
    if (!Number.isFinite(value) || value < 10_000) return DEFAULT_WEB_CHECK_TIMEOUT_MS;
    return Math.floor(value);
  }
}
