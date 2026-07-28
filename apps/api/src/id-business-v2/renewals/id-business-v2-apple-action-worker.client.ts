import { Injectable } from '@nestjs/common';
import { Prisma as PrismaNamespace } from '@prisma/client';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';

export type IdBusinessV2AppleActionType = 'topup' | 'open_subscription' | 'cancel_subscription';

export interface IdBusinessV2AppleActionWorkerInput {
  operationId: string;
  taskType: IdBusinessV2AppleActionType;
  appleAccount: {
    id: string;
    appleId: string;
    password: string;
    region: string;
    currency: string;
    currentBalance: string;
    status: string;
  };
  refs: {
    activationId: string;
    orderId: string | null;
    giftCardId: string | null;
  };
  inputPayload: Record<string, unknown>;
}

export interface IdBusinessV2AppleActionWorkerResult {
  status: 'success' | 'manual_required' | 'failed';
  message: string;
  errorCode: string | null;
  workerConfigFingerprint: string;
  resultPayload: Record<string, unknown>;
  applePageEvidence: Record<string, string> | null;
}

interface WorkerCommandConfig {
  command: string;
  args: string[];
  timeoutMs: number;
  fingerprint: string;
}

const DEFAULT_TIMEOUT_MS = 180_000;
const DEFAULT_WORKER_PATH = resolve(__dirname, '../../../../../scripts/apple-action-worker.mjs');
const ACTION_RECIPE_ENV_KEYS: Record<IdBusinessV2AppleActionType, string> = {
  topup: 'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
  open_subscription: 'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON',
  cancel_subscription: 'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON'
};
const ACTION_SAFETY_LIMIT_ENV_KEYS: Partial<Record<IdBusinessV2AppleActionType, string>> = {
  topup: 'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE',
  open_subscription: 'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT'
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
const RECIPE_SELECTOR_STEP_TYPES = new Set([
  'click',
  'fill',
  'select',
  'check',
  'press',
  'wait_for_selector',
  'waitForSelector',
  'assert_selector',
  'assertSelector'
]);
const RECIPE_TEXT_STEP_TYPES = new Set([
  'wait_for_text',
  'waitForText',
  'assert_text',
  'assertText'
]);

@Injectable()
export class IdBusinessV2AppleActionWorkerClient {
  getRuntimeStatus() {
    const workerLoopEnabled = this.isWorkerLoopEnabled();
    let commandConfig: WorkerCommandConfig | null = null;
    let configurationError: string | null = null;
    try {
      commandConfig = this.getCommandConfig();
    } catch (error) {
      configurationError = error instanceof Error ? error.message : 'Apple 动作 Worker 配置无效';
    }
    const allowDestructiveRecipes = this.isEnabledFlag(
      process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES
    );
    const actions = (
      ['topup', 'open_subscription', 'cancel_subscription'] as IdBusinessV2AppleActionType[]
    ).map((taskType) => {
      const recipeEnvKey = ACTION_RECIPE_ENV_KEYS[taskType];
      const recipeStatus = this.getRecipeStatus(taskType, recipeEnvKey);
      const safetyLimitStatus = this.getSafetyLimitStatus(taskType);
      const automaticReady = Boolean(
        workerLoopEnabled &&
        commandConfig &&
        allowDestructiveRecipes &&
        recipeStatus.valid &&
        safetyLimitStatus.configured
      );
      return {
        taskType,
        recipeConfigured: recipeStatus.configured,
        recipeValid: recipeStatus.valid,
        recipeErrorCode: recipeStatus.errorCode,
        safetyLimitRequired: safetyLimitStatus.required,
        safetyLimitConfigured: safetyLimitStatus.configured,
        safetyLimit: safetyLimitStatus.value,
        safetyLimitEnvKey: safetyLimitStatus.envKey,
        safetyLimitErrorCode: safetyLimitStatus.errorCode,
        automaticReady,
        nextStep: automaticReady ? ('waiting_worker' as const) : ('manual_required' as const)
      };
    });
    if (!configurationError) {
      const invalidAction = actions.find(
        (action) =>
          (action.recipeConfigured && !action.recipeValid) ||
          (action.safetyLimitRequired &&
            Boolean(process.env[action.safetyLimitEnvKey ?? '']?.trim()) &&
            !action.safetyLimitConfigured)
      );
      if (invalidAction) {
        configurationError = `${invalidAction.taskType} Apple 动作配置无效`;
      }
    }

    return {
      workerLoopEnabled,
      actionWorkerDisabled: !commandConfig,
      commandConfigured: Boolean(commandConfig),
      configurationError,
      allowDestructiveRecipes,
      workerConfigFingerprint: commandConfig?.fingerprint ?? null,
      actions
    };
  }

  isWorkerLoopEnabled() {
    const explicit = process.env.ID_BUSINESS_V2_APPLE_WORKER_ENABLED;
    if (explicit !== undefined) return explicit.trim().toLowerCase() !== 'false';
    return process.env.APPLE_WEB_CHECK_WORKER_ENABLED !== 'false';
  }

  async execute(
    input: IdBusinessV2AppleActionWorkerInput
  ): Promise<IdBusinessV2AppleActionWorkerResult> {
    let config: WorkerCommandConfig | null;
    try {
      config = this.getCommandConfig();
    } catch (error) {
      return {
        status: 'failed',
        message: error instanceof Error ? error.message : 'Apple 动作 Worker 配置无效',
        errorCode: 'apple_action_worker_configuration_invalid',
        workerConfigFingerprint: this.getDisabledConfigFingerprint(),
        resultPayload: {
          source: 'id_business_v2_apple_action_worker',
          workerStatus: 'failed',
          receivedTaskType: input.taskType
        },
        applePageEvidence: null
      };
    }
    if (!config) {
      return {
        status: 'manual_required',
        message: 'Apple 动作 Worker 已停用，任务已转人工处理',
        errorCode: 'apple_action_worker_disabled',
        workerConfigFingerprint: this.getDisabledConfigFingerprint(),
        resultPayload: {
          source: 'id_business_v2_apple_action_worker',
          workerStatus: 'manual_required',
          receivedTaskType: input.taskType
        },
        applePageEvidence: null
      };
    }

    const sensitiveValues = this.collectSensitiveValues(input);
    try {
      const rawResult = await this.runCommand(config, {
        taskId: input.operationId,
        taskType: input.taskType,
        appleAccount: input.appleAccount,
        refs: input.refs,
        inputPayload: input.inputPayload,
        workerConfigFingerprint: config.fingerprint,
        requestedAt: new Date().toISOString()
      });
      const status = this.parseStatus(rawResult.status);
      const message = this.sanitizeText(
        this.getString(rawResult.message) ?? this.defaultMessage(status),
        sensitiveValues
      );
      const errorCode = this.sanitizeNullableText(
        this.getString(rawResult.errorCode),
        sensitiveValues,
        120
      );
      const resultPayload = this.sanitizePayload(
        this.toObject(rawResult.resultPayload) ?? {},
        sensitiveValues
      );
      const applePageEvidence = this.normalizeAppleEvidence(resultPayload, input.taskType);

      if (status === 'success' && !applePageEvidence) {
        return {
          status: 'failed',
          message: 'Apple 动作 Worker 返回成功，但缺少匹配动作的 Apple 官方页面证据',
          errorCode: 'apple_action_worker_evidence_missing',
          workerConfigFingerprint: config.fingerprint,
          resultPayload,
          applePageEvidence: null
        };
      }

      return {
        status,
        message,
        errorCode,
        workerConfigFingerprint: config.fingerprint,
        resultPayload,
        applePageEvidence
      };
    } catch (error) {
      const message = this.sanitizeText(
        error instanceof Error ? error.message : 'Apple 动作 Worker 执行失败',
        sensitiveValues
      );
      return {
        status: 'failed',
        message: `Apple 动作 Worker 执行失败：${message}`,
        errorCode: 'apple_action_worker_runtime_error',
        workerConfigFingerprint: config.fingerprint,
        resultPayload: {
          source: 'id_business_v2_apple_action_worker',
          workerStatus: 'failed',
          receivedTaskType: input.taskType
        },
        applePageEvidence: null
      };
    }
  }

  private getCommandConfig(): WorkerCommandConfig | null {
    if (this.isEnabledFlag(process.env.APPLE_ACTION_WORKER_DISABLED)) return null;
    const command = process.env.APPLE_ACTION_WORKER_COMMAND?.trim() || 'node';
    const args = this.parseArgs(process.env.APPLE_ACTION_WORKER_ARGS, [DEFAULT_WORKER_PATH]);
    const timeoutMs = this.parseTimeout(process.env.APPLE_ACTION_WORKER_TIMEOUT_MS);
    const fingerprint = `sha256:${createHash('sha256')
      .update(
        JSON.stringify({
          command,
          args,
          timeoutMs,
          signInUrlHash: this.hashValue(process.env.APPLE_ACTION_WORKER_SIGN_IN_URL),
          sessionDirHash: this.hashValue(process.env.APPLE_ACTION_WORKER_SESSION_DIR),
          proxyHash: this.hashValue(
            process.env.APPLE_ACTION_WORKER_PROXY_SERVER ?? process.env.APPLE_WEB_CHECK_PROXY_SERVER
          ),
          headless: process.env.APPLE_ACTION_WORKER_HEADLESS !== 'false',
          allowDestructiveRecipes: this.isEnabledFlag(
            process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES
          ),
          safetyLimitHashes: Object.fromEntries(
            Object.entries(ACTION_SAFETY_LIMIT_ENV_KEYS).map(([taskType, envKey]) => [
              taskType,
              this.hashValue(process.env[envKey])
            ])
          ),
          recipeHashes: Object.fromEntries(
            Object.entries(ACTION_RECIPE_ENV_KEYS).map(([taskType, envKey]) => [
              taskType,
              this.hashValue(process.env[envKey])
            ])
          )
        })
      )
      .digest('hex')}`;
    return {
      command,
      args,
      timeoutMs,
      fingerprint
    };
  }

  private getDisabledConfigFingerprint() {
    return `sha256:${createHash('sha256').update('apple-action-worker-disabled').digest('hex')}`;
  }

  private parseArgs(value: string | undefined, fallback: string[]) {
    if (!value?.trim()) return fallback;
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
      throw new Error('APPLE_ACTION_WORKER_ARGS 必须是 JSON 字符串数组');
    }
    return parsed.map((item, index) => {
      if (index !== 0 || !item.startsWith('scripts/')) return item;
      const workspacePath = resolve(__dirname, '../../../../..', item);
      return existsSync(workspacePath) ? workspacePath : item;
    });
  }

  private parseTimeout(value: string | undefined) {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 5_000 || parsed > 600_000) {
      return DEFAULT_TIMEOUT_MS;
    }
    return parsed;
  }

  private getRecipeStatus(taskType: IdBusinessV2AppleActionType, envKey: string) {
    const rawRecipe = process.env[envKey]?.trim();
    if (!rawRecipe) {
      return {
        configured: false,
        valid: false,
        errorCode: 'apple_action_recipe_missing'
      };
    }
    let recipe: Record<string, unknown> | null;
    try {
      recipe = this.toObject(JSON.parse(rawRecipe));
    } catch {
      return {
        configured: true,
        valid: false,
        errorCode: 'apple_action_recipe_invalid_json'
      };
    }
    if (!recipe) {
      return {
        configured: true,
        valid: false,
        errorCode: 'apple_action_recipe_invalid_object'
      };
    }
    const errorCode = this.validateRecipe(taskType, recipe);
    return {
      configured: true,
      valid: errorCode === null,
      errorCode
    };
  }

  private validateRecipe(taskType: IdBusinessV2AppleActionType, recipe: Record<string, unknown>) {
    const startUrl = this.getString(recipe.startUrl) ?? this.getString(recipe.url);
    if (!this.normalizeOfficialUrl(startUrl)) return 'apple_action_recipe_start_url_invalid';

    const steps = Array.isArray(recipe.steps) ? recipe.steps : [];
    if (!steps.length) return 'apple_action_recipe_steps_missing';
    for (const rawStep of steps) {
      const step = this.toObject(rawStep);
      if (!step) return 'apple_action_recipe_step_invalid';
      const type = this.getString(step.type);
      if (!type || !ALLOWED_RECIPE_STEP_TYPES.has(type)) {
        return 'apple_action_recipe_step_type_invalid';
      }
      if (type === 'goto' && !this.normalizeOfficialUrl(this.getString(step.url))) {
        return 'apple_action_recipe_step_url_invalid';
      }
      if (RECIPE_SELECTOR_STEP_TYPES.has(type) && !this.getString(step.selector)) {
        return 'apple_action_recipe_step_selector_missing';
      }
      if (
        (type === 'fill' || type === 'select') &&
        !this.getString(step.value) &&
        !this.getString(step.valueFrom)
      ) {
        return 'apple_action_recipe_step_value_missing';
      }
      if (type === 'press' && !this.getString(step.key)) {
        return 'apple_action_recipe_step_key_missing';
      }
      if (
        RECIPE_TEXT_STEP_TYPES.has(type) &&
        !this.getString(step.text) &&
        !this.getString(step.textFrom)
      ) {
        return 'apple_action_recipe_step_text_missing';
      }
    }

    const successSelectors = this.getStringList(recipe.successSelectors ?? recipe.successSelector);
    const successTexts = this.getStringList(recipe.successTexts ?? recipe.successText);
    const successTextPaths = this.getStringList(recipe.successTextFrom ?? recipe.successTextsFrom);
    if (!successSelectors.length && !successTexts.length && !successTextPaths.length) {
      return 'apple_action_recipe_success_assertion_missing';
    }

    const confirmationFields: Record<IdBusinessV2AppleActionType, string> = {
      topup: 'confirmTopupAutomation',
      open_subscription: 'confirmOpenSubscriptionAutomation',
      cancel_subscription: 'confirmCancelSubscriptionAutomation'
    };
    if (!(this.getString(recipe.confirmationField) ?? confirmationFields[taskType])) {
      return 'apple_action_recipe_confirmation_missing';
    }
    return null;
  }

  private getSafetyLimitStatus(taskType: IdBusinessV2AppleActionType) {
    const envKey = ACTION_SAFETY_LIMIT_ENV_KEYS[taskType] ?? null;
    if (!envKey) {
      return {
        required: false,
        configured: true,
        value: null,
        envKey: null,
        errorCode: null
      };
    }
    const rawValue = process.env[envKey]?.trim();
    if (!rawValue) {
      return {
        required: true,
        configured: false,
        value: null,
        envKey,
        errorCode: 'apple_action_safety_limit_missing'
      };
    }
    try {
      const value = new PrismaNamespace.Decimal(rawValue);
      if (!value.isFinite() || value.lessThanOrEqualTo(0) || value.decimalPlaces() > 4) {
        throw new Error('invalid safety limit');
      }
      return {
        required: true,
        configured: true,
        value: value.toString(),
        envKey,
        errorCode: null
      };
    } catch {
      return {
        required: true,
        configured: false,
        value: null,
        envKey,
        errorCode: 'apple_action_safety_limit_invalid'
      };
    }
  }

  private runCommand(
    config: WorkerCommandConfig,
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    return new Promise((resolvePromise, reject) => {
      const child = spawn(config.command, config.args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: process.env
      });
      let settled = false;
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill('SIGKILL');
        reject(new Error('执行超时'));
      }, config.timeoutMs);

      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        stdout += chunk;
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk;
      });
      child.on('error', (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (code !== 0) {
          reject(new Error(`执行器退出码 ${code ?? 'unknown'}，stderr=${stderr.length}`));
          return;
        }
        try {
          const result = this.toObject(JSON.parse(stdout));
          if (!result) throw new Error('执行器返回值必须是 JSON object');
          resolvePromise(result);
        } catch (error) {
          reject(error);
        }
      });
      child.stdin.end(JSON.stringify(payload));
    });
  }

  private parseStatus(value: unknown) {
    if (value === 'success' || value === 'manual_required' || value === 'failed') {
      return value;
    }
    throw new Error('Apple 动作 Worker 返回了无效状态');
  }

  private normalizeAppleEvidence(
    payload: Record<string, unknown>,
    taskType: IdBusinessV2AppleActionType
  ) {
    const evidence = this.toObject(payload.applePageEvidence);
    if (!evidence) return null;
    const actionType =
      this.getString(evidence.actionType) ??
      this.getString(evidence.taskType) ??
      this.getString(evidence.action);
    if (actionType !== taskType) return null;
    const pageUrl = this.normalizeOfficialUrl(
      this.getString(evidence.pageUrl) ?? this.getString(evidence.url)
    );
    if (!pageUrl || /\/sign-?in\b/i.test(new URL(pageUrl).pathname)) return null;
    const completedAtValue =
      this.getString(evidence.completedAt) ??
      this.getString(evidence.checkedAt) ??
      this.getString(evidence.finishedAt);
    const completedAt = completedAtValue ? new Date(completedAtValue) : null;
    if (!completedAt || Number.isNaN(completedAt.getTime())) return null;
    const pageTitle = this.getString(evidence.pageTitle) ?? '';
    const evidenceSummary =
      this.getString(evidence.evidenceSummary) ??
      this.getString(evidence.pageSummary) ??
      this.getString(evidence.summary) ??
      pageTitle;
    if (!evidenceSummary) return null;
    const resultState = this.getString(evidence.resultState) ?? this.getString(evidence.status);
    if (resultState !== 'completed') return null;
    return {
      actionType: taskType,
      pageUrl,
      pageTitle: pageTitle.slice(0, 240),
      completedAt: completedAt.toISOString(),
      evidenceSummary: evidenceSummary.slice(0, 500),
      resultState
    };
  }

  private normalizeOfficialUrl(value: string | null) {
    if (!value) return null;
    try {
      const url = new URL(value);
      const hostname = url.hostname.toLowerCase();
      if (
        url.protocol !== 'https:' ||
        (hostname !== 'apple.com' && !hostname.endsWith('.apple.com'))
      ) {
        return null;
      }
      return `${url.origin}${url.pathname}`;
    } catch {
      return null;
    }
  }

  private collectSensitiveValues(input: IdBusinessV2AppleActionWorkerInput) {
    const candidates: unknown[] = [
      input.appleAccount.appleId,
      input.appleAccount.password,
      ...Object.values(input.inputPayload)
    ];
    return candidates
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
      .map((value) => value.trim());
  }

  private sanitizePayload(
    value: unknown,
    sensitiveValues: string[],
    depth = 0
  ): Record<string, unknown> {
    const sanitized = this.sanitizeValue(value, sensitiveValues, depth);
    return this.toObject(sanitized) ?? {};
  }

  private sanitizeValue(value: unknown, sensitiveValues: string[], depth: number): unknown {
    if (depth > 8) return '[TRUNCATED]';
    if (typeof value === 'string') return this.sanitizeText(value, sensitiveValues);
    if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
      return value;
    }
    if (Array.isArray(value)) {
      return value
        .slice(0, 100)
        .map((item) => this.sanitizeValue(item, sensitiveValues, depth + 1));
    }
    const object = this.toObject(value);
    if (!object) return null;
    return Object.fromEntries(
      Object.entries(object)
        .slice(0, 200)
        .map(([key, item]) => [key, this.sanitizeValue(item, sensitiveValues, depth + 1)])
    );
  }

  private sanitizeText(value: string, sensitiveValues: string[]) {
    let sanitized = value.slice(0, 4000);
    for (const sensitive of sensitiveValues) {
      sanitized = sanitized.split(sensitive).join('[REDACTED]');
    }
    return sanitized
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
      .replace(/\b[A-Z0-9]{10,64}\b/gi, '[REDACTED_CODE]')
      .replace(/\b\d{6,}\b/g, '[REDACTED_NUMBER]');
  }

  private sanitizeNullableText(value: string | null, sensitiveValues: string[], maxLength: number) {
    return value ? this.sanitizeText(value, sensitiveValues).slice(0, maxLength) : null;
  }

  private defaultMessage(status: IdBusinessV2AppleActionWorkerResult['status']) {
    if (status === 'success') return 'Apple 动作 Worker 已完成';
    if (status === 'manual_required') return 'Apple 动作 Worker 要求人工处理';
    return 'Apple 动作 Worker 执行失败';
  }

  private isEnabledFlag(value: string | undefined) {
    return ['1', 'true', 'yes', 'on'].includes(value?.trim().toLowerCase() ?? '');
  }

  private hashValue(value: string | undefined) {
    return value ? `sha256:${createHash('sha256').update(value).digest('hex')}` : null;
  }

  private getStringList(value: unknown) {
    if (typeof value === 'string') return this.getString(value) ? [value.trim()] : [];
    if (!Array.isArray(value)) return [];
    return value
      .map((item) => this.getString(item))
      .filter((item): item is string => Boolean(item));
  }

  private getString(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private toObject(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  }
}
