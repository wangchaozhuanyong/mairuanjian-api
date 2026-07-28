import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  IdBusinessV2AppleActionWorkerClient,
  type IdBusinessV2AppleActionWorkerInput
} from './id-business-v2-apple-action-worker.client';

const managedEnvKeys = [
  'APPLE_ACTION_WORKER_DISABLED',
  'APPLE_ACTION_WORKER_COMMAND',
  'APPLE_ACTION_WORKER_ARGS',
  'APPLE_ACTION_WORKER_TIMEOUT_MS',
  'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES',
  'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
  'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON',
  'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
  'ID_BUSINESS_V2_APPLE_WORKER_ENABLED',
  'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE',
  'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT'
] as const;

const originalEnv = new Map<string, string | undefined>();

function makeInput(
  overrides: Partial<IdBusinessV2AppleActionWorkerInput> = {}
): IdBusinessV2AppleActionWorkerInput {
  return {
    operationId: '11111111-1111-4111-8111-111111111111',
    taskType: 'topup',
    appleAccount: {
      id: '22222222-2222-4222-8222-222222222222',
      appleId: 'real-account@example.com',
      password: 'secret-password',
      region: 'US',
      currency: 'USD',
      currentBalance: '20',
      status: 'normal'
    },
    refs: {
      activationId: '33333333-3333-4333-8333-333333333333',
      orderId: null,
      giftCardId: '44444444-4444-4444-8444-444444444444'
    },
    inputPayload: {
      confirmTopupAutomation: true,
      giftCardCode: 'ABCD1234567890'
    },
    ...overrides
  };
}

function configureInlineWorker(source: string) {
  process.env.APPLE_ACTION_WORKER_DISABLED = 'false';
  process.env.APPLE_ACTION_WORKER_COMMAND = 'node';
  process.env.APPLE_ACTION_WORKER_ARGS = JSON.stringify(['-e', source]);
  process.env.APPLE_ACTION_WORKER_TIMEOUT_MS = '10000';
}

function makeRecipe(confirmationField: string) {
  return JSON.stringify({
    startUrl: 'https://account.apple.com/account/manage',
    steps: [
      {
        type: 'wait_for_selector',
        selector: '[data-testid="subscription"]'
      }
    ],
    successSelectors: ['[data-testid="action-complete"]'],
    confirmationField
  });
}

describe('IdBusinessV2AppleActionWorkerClient', () => {
  const client = new IdBusinessV2AppleActionWorkerClient();

  beforeEach(() => {
    for (const key of managedEnvKeys) {
      originalEnv.set(key, process.env[key]);
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of managedEnvKeys) {
      const value = originalEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    originalEnv.clear();
  });

  it('accepts success only with matching Apple official page evidence and redacts secrets', async () => {
    configureInlineWorker(`
      let input = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (chunk) => { input += chunk; });
      process.stdin.on('end', () => {
        const payload = JSON.parse(input);
        process.stdout.write(JSON.stringify({
          status: 'success',
          message: 'done ' + payload.appleAccount.appleId + ' ' + payload.inputPayload.giftCardCode,
          resultPayload: {
            echoedPassword: payload.appleAccount.password,
            applePageEvidence: {
              actionType: payload.taskType,
              pageUrl: 'https://account.apple.com/account/manage?token=secret',
              pageTitle: 'Apple Account',
              completedAt: '2026-07-26T12:00:00.000Z',
              evidenceSummary: 'topup completed for ' + payload.appleAccount.appleId,
              resultState: 'completed'
            }
          }
        }));
      });
    `);

    const result = await client.execute(makeInput());
    const serialized = JSON.stringify(result);

    expect(result.status).toBe('success');
    expect(result.applePageEvidence).toMatchObject({
      actionType: 'topup',
      pageUrl: 'https://account.apple.com/account/manage',
      resultState: 'completed'
    });
    expect(serialized).not.toContain('real-account@example.com');
    expect(serialized).not.toContain('secret-password');
    expect(serialized).not.toContain('ABCD1234567890');
  });

  it('rejects a worker success without matching official evidence', async () => {
    configureInlineWorker(`
      process.stdin.resume();
      process.stdin.on('end', () => {
        process.stdout.write(JSON.stringify({
          status: 'success',
          message: 'done',
          resultPayload: {
            applePageEvidence: {
              actionType: 'cancel_subscription',
              pageUrl: 'https://example.com/fake',
              completedAt: '2026-07-26T12:00:00.000Z',
              evidenceSummary: 'fake'
            }
          }
        }));
      });
    `);

    const result = await client.execute(makeInput());

    expect(result).toMatchObject({
      status: 'failed',
      errorCode: 'apple_action_worker_evidence_missing',
      applePageEvidence: null
    });
  });

  it('rejects official evidence whose result state is not completed', async () => {
    configureInlineWorker(`
      process.stdin.resume();
      process.stdin.on('end', () => {
        process.stdout.write(JSON.stringify({
          status: 'success',
          message: 'pending',
          resultPayload: {
            applePageEvidence: {
              actionType: 'topup',
              pageUrl: 'https://account.apple.com/account/manage',
              completedAt: '2026-07-26T12:00:00.000Z',
              evidenceSummary: 'topup still pending',
              resultState: 'pending'
            }
          }
        }));
      });
    `);

    const result = await client.execute(makeInput());

    expect(result).toMatchObject({
      status: 'failed',
      errorCode: 'apple_action_worker_evidence_missing',
      applePageEvidence: null
    });
  });

  it('redacts one-time verification codes echoed by the external worker', async () => {
    configureInlineWorker(`
      let input = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (chunk) => { input += chunk; });
      process.stdin.on('end', () => {
        const payload = JSON.parse(input);
        process.stdout.write(JSON.stringify({
          status: 'manual_required',
          message: 'verification failed ' + payload.inputPayload.verificationCode,
          errorCode: 'apple_action_worker_verification_required',
          resultPayload: {
            echoedVerificationCode: payload.inputPayload.verificationCode
          }
        }));
      });
    `);

    const result = await client.execute(
      makeInput({
        inputPayload: {
          confirmTopupAutomation: true,
          giftCardCode: 'ABCD1234567890',
          manualInputType: 'verification_code',
          verificationCode: '123456'
        }
      })
    );
    const serialized = JSON.stringify(result);

    expect(result.status).toBe('manual_required');
    expect(serialized).not.toContain('123456');
    expect(serialized).toContain('[REDACTED]');
  });

  it('reports disabled and unconfigured destructive actions as manual boundaries', async () => {
    process.env.APPLE_ACTION_WORKER_DISABLED = 'true';
    process.env.ID_BUSINESS_V2_APPLE_WORKER_ENABLED = 'true';

    const result = await client.execute(makeInput());
    const runtime = client.getRuntimeStatus();

    expect(result).toMatchObject({
      status: 'manual_required',
      errorCode: 'apple_action_worker_disabled'
    });
    expect(runtime).toMatchObject({
      workerLoopEnabled: true,
      actionWorkerDisabled: true,
      commandConfigured: false
    });
    expect(runtime.actions.every((action) => action.nextStep === 'manual_required')).toBe(true);
  });

  it('marks V2 actions ready only with valid recipes and explicit amount safety limits', () => {
    process.env.ID_BUSINESS_V2_APPLE_WORKER_ENABLED = 'true';
    process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES = 'true';
    process.env.APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON = makeRecipe('confirmTopupAutomation');
    process.env.APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON = makeRecipe(
      'confirmOpenSubscriptionAutomation'
    );
    process.env.APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON = makeRecipe(
      'confirmCancelSubscriptionAutomation'
    );
    process.env.ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE = '25';

    const missingOpenLimit = client.getRuntimeStatus();

    expect(missingOpenLimit.actions).toEqual([
      expect.objectContaining({
        taskType: 'topup',
        recipeValid: true,
        safetyLimitConfigured: true,
        safetyLimit: '25',
        automaticReady: true
      }),
      expect.objectContaining({
        taskType: 'open_subscription',
        recipeValid: true,
        safetyLimitConfigured: false,
        safetyLimitErrorCode: 'apple_action_safety_limit_missing',
        automaticReady: false
      }),
      expect.objectContaining({
        taskType: 'cancel_subscription',
        recipeValid: true,
        safetyLimitRequired: false,
        safetyLimitConfigured: true,
        automaticReady: true
      })
    ]);

    process.env.ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT = '15.5';
    const ready = client.getRuntimeStatus();

    expect(ready.configurationError).toBeNull();
    expect(ready.actions.every((action) => action.automaticReady)).toBe(true);
    expect(ready.actions.find((action) => action.taskType === 'open_subscription')).toMatchObject({
      safetyLimit: '15.5',
      safetyLimitConfigured: true
    });
  });

  it('rejects malformed or non-Apple recipes from runtime readiness', () => {
    process.env.ID_BUSINESS_V2_APPLE_WORKER_ENABLED = 'true';
    process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES = 'true';
    process.env.ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE = '25';
    process.env.APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON = JSON.stringify({
      startUrl: 'https://apple.com.example.test/fake',
      steps: [{ type: 'click', selector: '#confirm' }],
      successSelectors: ['#done']
    });

    const runtime = client.getRuntimeStatus();
    const topup = runtime.actions.find((action) => action.taskType === 'topup');

    expect(runtime.configurationError).toBe('topup Apple 动作配置无效');
    expect(topup).toMatchObject({
      recipeConfigured: true,
      recipeValid: false,
      recipeErrorCode: 'apple_action_recipe_start_url_invalid',
      automaticReady: false,
      nextStep: 'manual_required'
    });
  });
});
