import { Prisma as PrismaNamespace } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { IdBusinessV2RenewalSettlementService } from './id-business-v2-renewal-settlement.service';

const operationId = '11111111-1111-4111-8111-111111111111';
const sourceActivationId = '22222222-2222-4222-8222-222222222222';
const accountId = '33333333-3333-4333-8333-333333333333';
const orderId = '44444444-4444-4444-8444-444444444444';
const giftCardId = '55555555-5555-4555-8555-555555555555';
const userId = '66666666-6666-4666-8666-666666666666';
const now = new Date('2026-07-26T12:00:00.000Z');
const evidenceCompletedAt = new Date(Date.now() - 1_000).toISOString();
const fingerprint = `sha256:${'a'.repeat(64)}`;
const decimal = (value: string) => new PrismaNamespace.Decimal(value);

const operator = {
  id: userId,
  username: 'admin',
  displayName: '管理员',
  roles: ['admin'],
  permissions: ['apple.renewal_task.update', 'apple.balance.adjust']
};

function makeOperation(overrides: Record<string, unknown> = {}) {
  return {
    id: operationId,
    sourceActivationId,
    targetOrderId: orderId,
    giftCardId: null,
    accountId,
    operationType: 'open',
    status: 'external_succeeded_pending_settlement',
    idempotencyKey: 'renewal_open:test-request',
    requestFingerprint: 'b'.repeat(64),
    requestReason: null,
    appleOfficialExecuted: true,
    workerAttemptCount: 1,
    workerStartedAt: now,
    workerFinishedAt: now,
    workerConfigFingerprint: fingerprint,
    workerErrorCode: null,
    workerMessage: 'Apple 官网动作成功',
    workerResultPayload: {
      source: 'id_business_v2_renewal_worker',
      taskType: 'open_subscription',
      workerStatus: 'success',
      workerConfigFingerprint: fingerprint,
      applePageEvidence: {
        actionType: 'open_subscription',
        pageUrl: 'https://account.apple.com/account/manage?token=removed',
        pageTitle: 'Apple Account',
        completedAt: evidenceCompletedAt,
        evidenceSummary: 'Subscription active',
        resultState: 'completed'
      }
    },
    settlementAttemptCount: 0,
    settlementStartedAt: null,
    settlementFinishedAt: null,
    settlementErrorCode: null,
    settlementMessage: null,
    settledAt: null,
    failureResolution: null,
    failureResolutionReason: null,
    failureResolutionIdempotencyKey: null,
    failureResolvedAt: null,
    failureResolvedByUserId: null,
    createdByUserId: userId,
    updatedByUserId: userId,
    createdAt: now,
    updatedAt: now,
    sourceActivation: {
      id: sourceActivationId,
      orderId: '77777777-7777-4777-8777-777777777777',
      customerId: '88888888-8888-4888-8888-888888888888',
      accountId,
      serviceOptionId: '99999999-9999-4999-8999-999999999999',
      openedAt: new Date('2026-06-01T00:00:00.000Z'),
      dueAt: new Date('2026-07-30T00:00:00.000Z'),
      status: 'active',
      statusChangedAt: now,
      autoRenewalStatus: 'unknown',
      autoRenewalChangedAt: null,
      sortOrder: 1,
      remark: null,
      createdByUserId: userId,
      updatedByUserId: userId,
      createdAt: now,
      updatedAt: now,
      order: {
        id: '77777777-7777-4777-8777-777777777777',
        orderNo: 'V2-OLD-001'
      },
      customer: {
        id: '88888888-8888-4888-8888-888888888888',
        name: '测试客户'
      },
      serviceOption: {
        id: '99999999-9999-4999-8999-999999999999',
        code: 'plus',
        name: 'Plus'
      }
    },
    targetOrder: {
      id: orderId,
      orderNo: 'V2-NEW-001',
      status: 'waiting_external',
      receivedAmount: decimal('100'),
      platformFeeAmount: decimal('3'),
      balanceAmount: decimal('10'),
      balanceCostAmount: decimal('0'),
      profitAmount: null,
      openedAt: new Date('2026-07-30T00:00:00.000Z'),
      dueAt: new Date('2026-08-30T00:00:00.000Z'),
      activation: null
    },
    giftCard: null,
    account: {
      id: accountId,
      appleIdMasked: 'te***@example.com',
      currentBalance: decimal('30'),
      balanceCostAmount: decimal('90')
    },
    evidence: null,
    failureResolvedBy: null,
    ...overrides
  };
}

function createHarness(operation: ReturnType<typeof makeOperation>) {
  const tx = {
    $queryRaw: vi.fn(),
    idBusinessV2RenewalOperation: {
      findUnique: vi.fn().mockResolvedValue(operation),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 })
    },
    idBusinessV2RenewalEvidence: {
      create: vi.fn().mockResolvedValue({
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      })
    },
    idBusinessV2Account: {
      update: vi.fn().mockResolvedValue({})
    },
    idBusinessV2Order: {
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue({})
    },
    idBusinessV2Activation: {
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
      create: vi.fn().mockResolvedValue({
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
      })
    },
    idBusinessV2BalanceLedger: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn().mockResolvedValue({
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
      })
    },
    idBusinessV2GiftCard: {
      update: vi.fn().mockResolvedValue({})
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({})
    }
  };
  const detail = {
    ...operation,
    status: 'completed',
    settledAt: now,
    evidence: {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      operationId,
      actionType:
        operation.operationType === 'topup'
          ? 'topup'
          : operation.operationType === 'cancel'
            ? 'cancel_subscription'
            : 'open_subscription',
      pageUrl: 'https://account.apple.com/account/manage',
      pageTitle: 'Apple Account',
      evidenceSummary: 'Completed',
      completedAt: now,
      workerConfigFingerprint: fingerprint,
      payloadHash: 'd'.repeat(64),
      createdAt: now
    }
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
    idBusinessV2RenewalOperation: {
      findUnique: vi.fn().mockResolvedValue(detail)
    }
  };
  const balanceCalculator = {
    calculateConsumption: vi.fn().mockReturnValue({
      balanceAmount: decimal('10'),
      costAmount: decimal('30'),
      balanceBefore: decimal('30'),
      balanceAfter: decimal('20'),
      costBefore: decimal('90'),
      costAfter: decimal('60'),
      averageCostBefore: decimal('3'),
      averageCostAfter: decimal('3')
    })
  };
  const service = new IdBusinessV2RenewalSettlementService(
    prisma as never,
    balanceCalculator as never
  );
  return { service, prisma, tx, balanceCalculator };
}

describe('IdBusinessV2RenewalSettlementService', () => {
  it('atomically consumes balance, completes the order and creates an activation after open evidence', async () => {
    const operation = makeOperation();
    const { service, tx, balanceCalculator } = createHarness(operation);
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: operationId }])
      .mockResolvedValueOnce([
        {
          id: accountId,
          appleIdMasked: 'te***@example.com',
          currentBalance: decimal('30'),
          balanceCostAmount: decimal('90'),
          purchaseCost: decimal('5')
        }
      ])
      .mockResolvedValueOnce([{ id: orderId }]);
    tx.idBusinessV2Order.findUnique.mockResolvedValue({
      ...operation.targetOrder,
      customerId: operation.sourceActivation.customerId,
      serviceOptionId: operation.sourceActivation.serviceOptionId,
      accountId,
      deletedAt: null,
      refundCostAmount: null,
      sortOrder: 2,
      remark: '续费订单'
    });
    tx.idBusinessV2BalanceLedger.findUnique.mockResolvedValue(null);
    tx.idBusinessV2Activation.findUnique.mockResolvedValue(null);

    await service.settle(operationId, operator);

    expect(balanceCalculator.calculateConsumption).toHaveBeenCalledWith(
      {
        currentBalance: decimal('30'),
        balanceCostAmount: decimal('90')
      },
      decimal('10')
    );
    expect(tx.idBusinessV2BalanceLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        entryType: 'order_consumption',
        direction: 'debit',
        balanceAmount: decimal('10'),
        costAmount: decimal('30')
      })
    });
    expect(tx.idBusinessV2Order.update).toHaveBeenCalledWith({
      where: { id: orderId },
      data: expect.objectContaining({
        status: 'completed',
        balanceCostAmount: decimal('30'),
        profitAmount: decimal('67')
      })
    });
    expect(tx.idBusinessV2Activation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId,
        autoRenewalStatus: 'enabled'
      })
    });
    expect(tx.idBusinessV2RenewalOperation.update).toHaveBeenCalledWith({
      where: { id: operationId },
      data: expect.objectContaining({
        status: 'completed',
        settlementAttemptCount: { increment: 1 },
        settlementErrorCode: null
      })
    });
    expect(tx.idBusinessV2RenewalEvidence.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        operationId,
        actionType: 'open_subscription',
        pageUrl: 'https://account.apple.com/account/manage',
        payloadHash: expect.stringMatching(/^[0-9a-f]{64}$/)
      })
    });
  });

  it('returns the newly created activation as the open result instead of the source activation', async () => {
    const resultActivation = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      status: 'active',
      autoRenewalStatus: 'enabled',
      autoRenewalChangedAt: now
    };
    const operation = makeOperation({
      status: 'completed',
      targetOrder: {
        ...makeOperation().targetOrder,
        status: 'completed',
        activation: resultActivation
      }
    });
    const { service, prisma } = createHarness(operation);
    prisma.idBusinessV2RenewalOperation.findUnique.mockResolvedValue(operation);

    const detail = await service.getDetail(operationId);

    expect(detail.source.autoRenewalStatus).toBe('unknown');
    expect(detail.resultActivation).toEqual(resultActivation);
  });

  it('disables future auto renewal without cancelling the current activation', async () => {
    const operation = makeOperation({
      targetOrderId: null,
      targetOrder: null,
      operationType: 'cancel',
      requestReason: '客户不再续费',
      workerResultPayload: {
        source: 'id_business_v2_renewal_worker',
        taskType: 'cancel_subscription',
        workerStatus: 'success',
        workerConfigFingerprint: fingerprint,
        applePageEvidence: {
          actionType: 'cancel_subscription',
          pageUrl: 'https://account.apple.com/account/manage',
          pageTitle: 'Apple Account',
          completedAt: evidenceCompletedAt,
          evidenceSummary: 'Automatic renewal disabled',
          resultState: 'completed'
        }
      }
    });
    const { service, tx } = createHarness(operation);
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: operationId }])
      .mockResolvedValueOnce([{ id: sourceActivationId }]);
    tx.idBusinessV2Activation.findUnique.mockResolvedValue(operation.sourceActivation);

    await service.settle(operationId, operator);

    expect(tx.idBusinessV2Activation.update).toHaveBeenCalledWith({
      where: { id: sourceActivationId },
      data: expect.objectContaining({
        autoRenewalStatus: 'disabled'
      })
    });
    expect(tx.idBusinessV2Order.update).not.toHaveBeenCalled();
    expect(tx.idBusinessV2BalanceLedger.create).not.toHaveBeenCalled();
  });

  it('verifies a credited gift card without crediting the system balance twice', async () => {
    const operation = makeOperation({
      targetOrderId: null,
      targetOrder: null,
      giftCardId,
      operationType: 'topup',
      workerResultPayload: {
        source: 'id_business_v2_renewal_worker',
        taskType: 'topup',
        workerStatus: 'success',
        workerConfigFingerprint: fingerprint,
        applePageEvidence: {
          actionType: 'topup',
          pageUrl: 'https://account.apple.com/account/manage',
          pageTitle: 'Apple Account',
          completedAt: evidenceCompletedAt,
          evidenceSummary: 'Gift card redeemed',
          resultState: 'completed'
        }
      },
      giftCard: {
        id: giftCardId,
        codeMasked: 'ABCD****7890',
        faceValue: decimal('10'),
        exchangeRate: decimal('3'),
        costAmount: decimal('30'),
        status: 'credited'
      }
    });
    const { service, tx } = createHarness(operation);
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: operationId }])
      .mockResolvedValueOnce([
        {
          id: accountId,
          appleIdMasked: 'te***@example.com',
          currentBalance: decimal('30'),
          balanceCostAmount: decimal('90'),
          purchaseCost: decimal('5')
        }
      ])
      .mockResolvedValueOnce([
        {
          id: giftCardId,
          accountId,
          codeMasked: 'ABCD****7890',
          faceValue: decimal('10'),
          status: 'credited'
        }
      ]);
    tx.idBusinessV2BalanceLedger.findUnique.mockResolvedValue({
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      accountId,
      balanceAmount: decimal('10')
    });
    tx.idBusinessV2BalanceLedger.findFirst.mockResolvedValue(null);

    await service.settle(operationId, operator);

    expect(tx.idBusinessV2Account.update).not.toHaveBeenCalled();
    expect(tx.idBusinessV2GiftCard.update).not.toHaveBeenCalled();
    expect(tx.idBusinessV2BalanceLedger.create).not.toHaveBeenCalled();
    expect(tx.idBusinessV2RenewalOperation.update).toHaveBeenCalledWith({
      where: { id: operationId },
      data: expect.objectContaining({
        status: 'completed',
        settlementMessage: 'Apple 官网礼品卡兑换证据已核验'
      })
    });
  });

  it('reverses the credited balance when a failed topup is explicitly closed', async () => {
    const operation = makeOperation({
      targetOrderId: null,
      targetOrder: null,
      giftCardId,
      operationType: 'topup',
      status: 'failed',
      appleOfficialExecuted: false,
      workerErrorCode: 'apple_action_failed',
      workerMessage: 'Apple 官网明确返回兑换失败',
      workerResultPayload: {
        workerStatus: 'failed'
      },
      giftCard: {
        id: giftCardId,
        codeMasked: 'ABCD****7890',
        faceValue: decimal('10'),
        exchangeRate: decimal('3'),
        costAmount: decimal('30'),
        status: 'credited'
      }
    });
    const { service, tx } = createHarness(operation);
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: operationId }])
      .mockResolvedValueOnce([
        {
          id: accountId,
          appleIdMasked: 'te***@example.com',
          currentBalance: decimal('30'),
          balanceCostAmount: decimal('90'),
          purchaseCost: decimal('5')
        }
      ])
      .mockResolvedValueOnce([
        {
          id: giftCardId,
          accountId,
          codeMasked: 'ABCD****7890',
          faceValue: decimal('10'),
          status: 'credited'
        }
      ]);
    tx.idBusinessV2BalanceLedger.findUnique
      .mockResolvedValueOnce({
        id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        accountId
      })
      .mockResolvedValueOnce(null);

    await service.resolveFailure(
      operationId,
      {
        reason: '确认 Apple 未兑换，冲销系统入账',
        idempotencyKey: 'failure-test-001'
      },
      operator
    );

    expect(tx.idBusinessV2BalanceLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        entryType: 'gift_card_withdrawal',
        direction: 'debit',
        reversalOfEntryId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
      })
    });
    expect(tx.idBusinessV2GiftCard.update).toHaveBeenCalledWith({
      where: { id: giftCardId },
      data: expect.objectContaining({
        status: 'withdrawn'
      })
    });
    expect(tx.idBusinessV2RenewalOperation.update).toHaveBeenCalledWith({
      where: { id: operationId },
      data: expect.objectContaining({
        status: 'cancelled',
        failureResolution: 'topup_reversed',
        failureResolutionReason: '确认 Apple 未兑换，冲销系统入账'
      })
    });
  });

  it('keeps official success pending and records a safe settlement error for invalid evidence', async () => {
    const operation = makeOperation({
      workerResultPayload: {
        taskType: 'open_subscription',
        workerStatus: 'success',
        workerConfigFingerprint: fingerprint,
        applePageEvidence: {
          actionType: 'open_subscription',
          pageUrl: 'https://example.com/not-apple',
          completedAt: evidenceCompletedAt,
          evidenceSummary: 'Invalid host',
          resultState: 'completed'
        }
      }
    });
    const { service, tx } = createHarness(operation);
    tx.$queryRaw.mockResolvedValue([{ id: operationId }]);

    await expect(service.settle(operationId)).rejects.toThrow(
      'Apple Worker 成功证据不是 Apple 官方 HTTPS 页面'
    );

    expect(tx.idBusinessV2RenewalEvidence.create).not.toHaveBeenCalled();
    expect(tx.idBusinessV2RenewalOperation.updateMany).toHaveBeenCalledWith({
      where: {
        id: operationId,
        status: 'external_succeeded_pending_settlement',
        appleOfficialExecuted: true
      },
      data: expect.objectContaining({
        settlementAttemptCount: { increment: 1 },
        settlementErrorCode: 'id_business_v2_settlement_validation_failed'
      })
    });
  });
});
