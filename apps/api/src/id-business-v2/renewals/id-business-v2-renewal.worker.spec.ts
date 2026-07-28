import { Prisma as PrismaNamespace } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IdBusinessV2RenewalWorker } from './id-business-v2-renewal.worker';

const operationId = '11111111-1111-4111-8111-111111111111';
const activationId = '22222222-2222-4222-8222-222222222222';
const accountId = '33333333-3333-4333-8333-333333333333';
const targetOrderId = '44444444-4444-4444-8444-444444444444';
const giftCardId = '55555555-5555-4555-8555-555555555555';
const workerFingerprint = `sha256:${'a'.repeat(64)}`;
const safetyEnvKeys = [
  'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE',
  'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT'
] as const;
const originalSafetyEnv = new Map<string, string | undefined>();

function makeOperation(overrides: Record<string, unknown> = {}) {
  return {
    id: operationId,
    sourceActivationId: activationId,
    targetOrderId,
    giftCardId: null,
    accountId,
    operationType: 'open',
    status: 'processing',
    idempotencyKey: 'renewal_open:test-request',
    requestFingerprint: 'fingerprint',
    requestReason: null,
    appleOfficialExecuted: false,
    workerAttemptCount: 1,
    workerStartedAt: new Date('2026-07-26T12:00:00.000Z'),
    workerFinishedAt: null,
    workerConfigFingerprint: null,
    workerErrorCode: null,
    workerMessage: 'Apple Worker 正在执行',
    workerResultPayload: null,
    createdByUserId: null,
    updatedByUserId: null,
    createdAt: new Date('2026-07-26T11:59:00.000Z'),
    updatedAt: new Date('2026-07-26T12:00:00.000Z'),
    account: {
      id: accountId,
      appleIdEncrypted: 'encrypted-apple-id',
      passwordEncrypted: 'encrypted-password',
      currentBalance: {
        toString: () => '20'
      },
      countryOption: {
        code: 'US',
        name: '美国'
      },
      statusOption: {
        code: 'normal'
      }
    },
    sourceActivation: {
      order: {
        id: '66666666-6666-4666-8666-666666666666',
        websiteAccountEncrypted: 'encrypted-source-website'
      },
      serviceOption: {
        id: '77777777-7777-4777-8777-777777777777',
        code: 'plus',
        name: 'Plus'
      }
    },
    targetOrder: {
      id: targetOrderId,
      websiteAccountEncrypted: 'encrypted-target-website',
      balanceAmount: new PrismaNamespace.Decimal('8'),
      openedAt: new Date('2026-07-30T12:00:00.000Z'),
      dueAt: new Date('2026-08-30T12:00:00.000Z'),
      serviceOption: {
        id: '77777777-7777-4777-8777-777777777777',
        code: 'plus',
        name: 'Plus'
      }
    },
    giftCard: null,
    ...overrides
  };
}

describe('IdBusinessV2RenewalWorker', () => {
  const tx = {
    idBusinessV2RenewalOperation: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn()
    },
    auditLog: {
      create: vi.fn()
    }
  };
  const prisma = {
    $transaction: vi.fn(),
    idBusinessV2RenewalOperation: {
      count: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn()
    },
    idBusinessV2RenewalEvidence: {
      findFirst: vi.fn()
    }
  };
  const encryptionService = {
    decrypt: vi.fn((value: string | null) => {
      const values: Record<string, string> = {
        'encrypted-apple-id': 'worker-account@example.com',
        'encrypted-password': 'worker-password',
        'encrypted-target-website': 'customer@example.com',
        'encrypted-gift-card': 'ABCD1234567890'
      };
      return value ? (values[value] ?? null) : null;
    })
  };
  const workerClient = {
    isWorkerLoopEnabled: vi.fn(() => true),
    getRuntimeStatus: vi.fn(() => ({
      workerLoopEnabled: true,
      actionWorkerDisabled: false,
      commandConfigured: true,
      configurationError: null,
      allowDestructiveRecipes: true,
      workerConfigFingerprint: workerFingerprint,
      actions: [
        {
          taskType: 'topup',
          recipeConfigured: true,
          automaticReady: true,
          nextStep: 'waiting_worker'
        },
        {
          taskType: 'open_subscription',
          recipeConfigured: true,
          automaticReady: true,
          nextStep: 'waiting_worker'
        },
        {
          taskType: 'cancel_subscription',
          recipeConfigured: true,
          automaticReady: true,
          nextStep: 'waiting_worker'
        }
      ]
    })),
    execute: vi.fn()
  };
  const settlementService = {
    settle: vi.fn()
  };
  const worker = new IdBusinessV2RenewalWorker(
    prisma as never,
    encryptionService as never,
    workerClient as never,
    settlementService as never
  );

  beforeAll(() => {
    for (const key of safetyEnvKeys) originalSafetyEnv.set(key, process.env[key]);
    process.env.ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE = '25';
    process.env.ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT = '25';
  });

  beforeEach(() => {
    delete process.env.CLOUDFLARE_WORKER;
    process.env.ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE = '25';
    process.env.ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT = '25';
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback) => callback(tx));
    prisma.idBusinessV2RenewalOperation.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 1 });
    prisma.idBusinessV2RenewalOperation.findMany.mockResolvedValue([{ id: operationId }]);
    prisma.idBusinessV2RenewalOperation.findUnique.mockResolvedValue(makeOperation());
    prisma.idBusinessV2RenewalOperation.count.mockResolvedValue(0);
    prisma.idBusinessV2RenewalEvidence.findFirst.mockResolvedValue(null);
    tx.idBusinessV2RenewalOperation.updateMany.mockResolvedValue({ count: 1 });
    tx.auditLog.create.mockResolvedValue({ id: 'audit-1' });
    settlementService.settle.mockResolvedValue({});
  });

  it('does not start a persistent worker loop inside Cloudflare Workers', () => {
    process.env.CLOUDFLARE_WORKER = 'true';
    const setIntervalSpy = vi.spyOn(global, 'setInterval');

    worker.onModuleInit();

    expect(setIntervalSpy).not.toHaveBeenCalled();
    expect(workerClient.isWorkerLoopEnabled).not.toHaveBeenCalled();
    setIntervalSpy.mockRestore();
  });

  afterAll(() => {
    for (const key of safetyEnvKeys) {
      const value = originalSafetyEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('marks production automation ready only after all three current-fingerprint actions settle', async () => {
    const completedAt = new Date('2026-07-26T12:30:00.000Z');
    prisma.idBusinessV2RenewalEvidence.findFirst.mockImplementation(
      async ({ where }: { where: { actionType: string } }) => ({
        id: `evidence-${where.actionType}`,
        operationId: `operation-${where.actionType}`,
        actionType: where.actionType,
        pageUrl: 'https://account.apple.com/account/manage',
        completedAt,
        workerConfigFingerprint: workerFingerprint
      })
    );

    const result = await worker.getRuntimeStatus();

    expect(result.evidence).toEqual({
      queryOk: true,
      errorCode: null,
      verifiedCount: 3,
      requiredCount: 3,
      allVerified: true,
      actions: [
        expect.objectContaining({ taskType: 'topup', verified: true }),
        expect.objectContaining({ taskType: 'open_subscription', verified: true }),
        expect.objectContaining({ taskType: 'cancel_subscription', verified: true })
      ]
    });
    expect(result.productionAutomationReady).toBe(true);
    expect(prisma.idBusinessV2RenewalEvidence.findFirst).toHaveBeenCalledTimes(3);
    expect(prisma.idBusinessV2RenewalEvidence.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          actionType: 'open_subscription',
          workerConfigFingerprint: workerFingerprint,
          operation: {
            is: {
              operationType: 'open',
              status: 'completed',
              appleOfficialExecuted: true,
              workerConfigFingerprint: workerFingerprint,
              settledAt: { not: null }
            }
          }
        })
      })
    );
  });

  it('does not count non-Apple or mismatched evidence as a completed automation proof', async () => {
    prisma.idBusinessV2RenewalEvidence.findFirst.mockImplementation(
      async ({ where }: { where: { actionType: string } }) => ({
        id: `evidence-${where.actionType}`,
        operationId: `operation-${where.actionType}`,
        actionType: where.actionType === 'open_subscription' ? 'topup' : where.actionType,
        pageUrl:
          where.actionType === 'cancel_subscription'
            ? 'https://apple.com.example.test/fake'
            : 'https://account.apple.com/account/manage',
        completedAt: new Date('2026-07-26T12:30:00.000Z'),
        workerConfigFingerprint: workerFingerprint
      })
    );

    const result = await worker.getRuntimeStatus();

    expect(result.evidence.verifiedCount).toBe(1);
    expect(result.evidence.allVerified).toBe(false);
    expect(result.productionAutomationReady).toBe(false);
    expect(result.evidence.actions).toEqual([
      expect.objectContaining({ taskType: 'topup', verified: true }),
      expect.objectContaining({ taskType: 'open_subscription', verified: false }),
      expect.objectContaining({ taskType: 'cancel_subscription', verified: false })
    ]);
  });

  it('fails the evidence gate safely when the production evidence table is unavailable', async () => {
    prisma.idBusinessV2RenewalEvidence.findFirst.mockRejectedValue({
      code: 'P2021'
    });

    const result = await worker.getRuntimeStatus();

    expect(result.evidence).toEqual({
      queryOk: false,
      errorCode: 'database_query_P2021',
      verifiedCount: 0,
      requiredCount: 3,
      allVerified: false,
      actions: [
        expect.objectContaining({ taskType: 'topup', verified: false }),
        expect.objectContaining({ taskType: 'open_subscription', verified: false }),
        expect.objectContaining({ taskType: 'cancel_subscription', verified: false })
      ]
    });
    expect(result.productionAutomationReady).toBe(false);
  });

  it('runs an open action and only records official success as pending settlement', async () => {
    workerClient.execute.mockResolvedValue({
      status: 'success',
      message: 'Apple 官网开通动作已确认',
      errorCode: null,
      workerConfigFingerprint: `sha256:${'b'.repeat(64)}`,
      resultPayload: {
        source: 'apple_action_worker'
      },
      applePageEvidence: {
        actionType: 'open_subscription',
        pageUrl: 'https://account.apple.com/account/manage',
        pageTitle: 'Apple Account',
        completedAt: '2026-07-26T12:01:00.000Z',
        evidenceSummary: 'subscription active',
        resultState: 'completed'
      }
    });

    await worker.runOnce();

    expect(workerClient.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        operationId,
        taskType: 'open_subscription',
        appleAccount: expect.objectContaining({
          appleId: 'worker-account@example.com',
          password: 'worker-password'
        }),
        inputPayload: expect.objectContaining({
          confirmOpenSubscriptionAutomation: true,
          websiteAccount: 'customer@example.com',
          balanceAmount: '8'
        })
      })
    );
    expect(tx.idBusinessV2RenewalOperation.updateMany).toHaveBeenCalledWith({
      where: {
        id: operationId,
        status: 'processing'
      },
      data: expect.objectContaining({
        status: 'external_succeeded_pending_settlement',
        appleOfficialExecuted: true,
        workerResultPayload: expect.objectContaining({
          taskType: 'open_subscription',
          applePageEvidence: expect.objectContaining({
            pageUrl: 'https://account.apple.com/account/manage'
          })
        })
      })
    });
    expect(JSON.stringify(tx.auditLog.create.mock.calls)).not.toContain(
      'worker-account@example.com'
    );
    expect(JSON.stringify(tx.auditLog.create.mock.calls)).not.toContain('worker-password');
    expect(settlementService.settle).toHaveBeenCalledWith(operationId);
  });

  it('maps missing recipes to explicit manual status without claiming Apple success', async () => {
    prisma.idBusinessV2RenewalOperation.findUnique.mockResolvedValue(
      makeOperation({
        targetOrderId: null,
        giftCardId,
        operationType: 'topup',
        targetOrder: null,
        giftCard: {
          id: giftCardId,
          codeEncrypted: 'encrypted-gift-card',
          codeMasked: 'ABCD****7890',
          faceValue: new PrismaNamespace.Decimal('10')
        }
      })
    );
    workerClient.execute.mockResolvedValue({
      status: 'manual_required',
      message: '未配置 Apple 充值动作配方，已转人工',
      errorCode: 'apple_action_worker_recipe_required',
      workerConfigFingerprint: `sha256:${'c'.repeat(64)}`,
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'manual_required'
      },
      applePageEvidence: null
    });

    await worker.runOnce();

    expect(workerClient.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        taskType: 'topup',
        inputPayload: expect.objectContaining({
          confirmTopupAutomation: true,
          giftCardCode: 'ABCD1234567890'
        })
      })
    );
    expect(tx.idBusinessV2RenewalOperation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'waiting_manual',
          appleOfficialExecuted: false,
          workerErrorCode: 'apple_action_worker_recipe_required'
        })
      })
    );
    expect(settlementService.settle).not.toHaveBeenCalled();
  });

  it('moves topup above the configured amount safety limit to manual before worker execution', async () => {
    process.env.ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE = '5';
    prisma.idBusinessV2RenewalOperation.findUnique.mockResolvedValue(
      makeOperation({
        targetOrderId: null,
        giftCardId,
        operationType: 'topup',
        targetOrder: null,
        giftCard: {
          id: giftCardId,
          codeEncrypted: 'encrypted-gift-card',
          codeMasked: 'ABCD****7890',
          faceValue: new PrismaNamespace.Decimal('10')
        }
      })
    );

    await worker.runOnce();

    expect(workerClient.execute).not.toHaveBeenCalled();
    expect(tx.idBusinessV2RenewalOperation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'waiting_manual',
          appleOfficialExecuted: false,
          workerErrorCode: 'id_business_v2_topup_safety_limit_exceeded'
        })
      })
    );
    expect(settlementService.settle).not.toHaveBeenCalled();
  });

  it('maps verification challenges separately from generic manual handling', async () => {
    workerClient.execute.mockResolvedValue({
      status: 'manual_required',
      message: 'Apple 要求验证码或设备确认',
      errorCode: 'apple_action_worker_verification_required',
      workerConfigFingerprint: `sha256:${'d'.repeat(64)}`,
      resultPayload: {
        source: 'apple_action_worker',
        workerStatus: 'manual_required'
      },
      applePageEvidence: null
    });

    await worker.runOnce();

    expect(tx.idBusinessV2RenewalOperation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'waiting_verification',
          appleOfficialExecuted: false
        })
      })
    );
  });

  it('stops only the renewal worker loop when required database migrations are missing', async () => {
    prisma.idBusinessV2RenewalOperation.updateMany.mockReset();
    prisma.idBusinessV2RenewalOperation.updateMany.mockRejectedValue({
      code: 'P2022'
    });

    await expect(worker.runOnce()).resolves.toBeUndefined();
    const runtime = await worker.getRuntimeStatus();

    expect(runtime.workerLoopOperational).toBe(false);
    expect(runtime.runtimeBlockedErrorCode).toBe('database_query_P2022');
    expect(runtime.productionAutomationReady).toBe(false);
  });
});
