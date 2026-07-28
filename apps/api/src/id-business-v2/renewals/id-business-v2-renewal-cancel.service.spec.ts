import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IdBusinessV2ActivationStatusService } from '../activations/id-business-v2-activation-status.service';
import { IdBusinessV2RenewalCancelService } from './id-business-v2-renewal-cancel.service';

const activationId = '11111111-1111-4111-8111-111111111111';
const sourceOrderId = '22222222-2222-4222-8222-222222222222';
const accountId = '33333333-3333-4333-8333-333333333333';
const operationId = '44444444-4444-4444-8444-444444444444';
const now = new Date('2026-07-26T12:00:00.000Z');
const operator = {
  id: '99999999-9999-4999-8999-999999999999',
  username: 'admin',
  displayName: '管理员',
  roles: ['admin'],
  permissions: ['apple.renewal_task.update']
};

function makeDto(overrides: Record<string, unknown> = {}) {
  return {
    reason: '客户确认到期后不再续费',
    idempotencyKey: 'renewal-cancel-request-1001',
    ...overrides
  };
}

function makeActivation(overrides: Record<string, unknown> = {}) {
  return {
    id: activationId,
    orderId: sourceOrderId,
    accountId,
    order: {
      id: sourceOrderId,
      status: 'completed',
      deletedAt: null
    },
    account: {
      id: accountId,
      appleIdMasked: 'us***@example.com',
      recordStatus: 'active',
      deletedAt: null,
      statusOption: {
        code: 'normal',
        status: 'active',
        deletedAt: null
      }
    },
    ...overrides
  };
}

function makeOperation(overrides: Record<string, unknown> = {}) {
  return {
    id: operationId,
    sourceActivationId: activationId,
    targetOrderId: null,
    accountId,
    operationType: 'cancel',
    status: 'waiting_worker',
    idempotencyKey: 'renewal_cancel:renewal-cancel-request-1001',
    requestFingerprint: '',
    requestReason: '客户确认到期后不再续费',
    appleOfficialExecuted: false,
    createdByUserId: operator.id,
    updatedByUserId: operator.id,
    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

describe('IdBusinessV2RenewalCancelService', () => {
  const tx = {
    $queryRaw: vi.fn(),
    idBusinessV2Activation: {
      findFirst: vi.fn()
    },
    idBusinessV2RenewalOperation: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn()
    },
    idBusinessV2AccountLock: {
      findFirst: vi.fn()
    },
    auditLog: {
      create: vi.fn()
    }
  };
  const prisma = {
    $transaction: vi.fn(),
    idBusinessV2RenewalOperation: {
      findUnique: vi.fn()
    }
  };
  const service = new IdBusinessV2RenewalCancelService(
    prisma as never,
    new IdBusinessV2ActivationStatusService()
  );

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    prisma.$transaction.mockImplementation(async (callback) => callback(tx));
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: activationId }])
      .mockResolvedValueOnce([{ id: accountId }]);
    tx.idBusinessV2Activation.findFirst.mockResolvedValue(makeActivation());
    tx.idBusinessV2RenewalOperation.findUnique.mockResolvedValue(null);
    tx.idBusinessV2RenewalOperation.findFirst.mockResolvedValue(null);
    tx.idBusinessV2AccountLock.findFirst.mockResolvedValue(null);
    tx.idBusinessV2RenewalOperation.create.mockImplementation(async ({ data }) =>
      makeOperation({
        ...data,
        requestFingerprint: data.requestFingerprint
      })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates a waiting Apple cancellation without an order or local state mutation', async () => {
    const result = await service.create(activationId, makeDto(), operator);

    expect(tx.idBusinessV2RenewalOperation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sourceActivationId: activationId,
        targetOrderId: null,
        accountId,
        operationType: 'cancel',
        status: 'waiting_worker',
        requestReason: '客户确认到期后不再续费',
        appleOfficialExecuted: false
      })
    });
    expect(result).toMatchObject({
      operation: {
        id: operationId,
        targetOrderId: null,
        operationType: 'cancel',
        status: 'waiting_worker',
        appleOfficialExecuted: false
      },
      idempotentReplay: false,
      executionBoundary: {
        cancellationRequestCreated: true,
        accountReservedByRenewalOperation: true,
        sourceActivationChanged: false,
        systemBalanceChanged: false,
        appleOfficialCancellationExecuted: false,
        appleWorkerRequired: true,
        nextStep: 'waiting_apple_cancellation'
      }
    });
    const auditPayload = tx.auditLog.create.mock.calls[0]?.[0];
    expect(auditPayload.data.action).toBe('id_business_v2.renewal.cancel_request.create');
    expect(JSON.stringify(auditPayload)).not.toContain('renewal-cancel-request-1001');
    expect(JSON.stringify(result)).not.toContain('renewal-cancel-request-1001');
  });

  it('returns an exact idempotent replay without another operation or audit', async () => {
    const first = await service.create(activationId, makeDto(), operator);
    const fingerprint =
      tx.idBusinessV2RenewalOperation.create.mock.calls[0]?.[0].data.requestFingerprint;
    vi.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback) => callback(tx));
    tx.idBusinessV2RenewalOperation.findUnique.mockResolvedValue(
      makeOperation({ requestFingerprint: fingerprint })
    );

    const result = await service.create(activationId, makeDto(), operator);

    expect(result.idempotentReplay).toBe(true);
    expect(result.operation.id).toBe(first.operation.id);
    expect(tx.idBusinessV2RenewalOperation.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects a reused idempotency key with different cancellation content', async () => {
    tx.idBusinessV2RenewalOperation.findUnique.mockResolvedValue(
      makeOperation({ requestFingerprint: 'different-fingerprint' })
    );

    await expect(service.create(activationId, makeDto(), operator)).rejects.toThrow(
      '幂等键已用于其他取消续费内容'
    );
    expect(tx.idBusinessV2RenewalOperation.create).not.toHaveBeenCalled();
  });

  it('rejects malformed input or a non-actionable activation before writes', async () => {
    await expect(service.create('not-a-uuid', makeDto())).rejects.toBeInstanceOf(
      BadRequestException
    );
    await expect(service.create(activationId, makeDto({ reason: ' ' }))).rejects.toThrow(
      '取消原因必须是 2 至 2000 个字符'
    );

    tx.idBusinessV2Activation.findFirst.mockResolvedValueOnce(null);
    await expect(service.create(activationId, makeDto())).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.idBusinessV2RenewalOperation.create).not.toHaveBeenCalled();
  });

  it('rejects another renewal reservation or unrelated active order lock', async () => {
    tx.idBusinessV2RenewalOperation.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'other-operation' });
    await expect(service.create(activationId, makeDto())).rejects.toThrow(
      '该 ID 已有其他续费操作等待处理'
    );

    tx.$queryRaw
      .mockReset()
      .mockResolvedValueOnce([{ id: activationId }])
      .mockResolvedValueOnce([{ id: accountId }]);
    tx.idBusinessV2RenewalOperation.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    tx.idBusinessV2AccountLock.findFirst.mockResolvedValueOnce({ id: 'other-lock' });
    await expect(service.create(activationId, makeDto())).rejects.toThrow('该 ID 已被其他订单占用');
    expect(tx.idBusinessV2RenewalOperation.create).not.toHaveBeenCalled();
  });

  it('maps a concurrent unique race to an explicit truthful conflict', async () => {
    prisma.$transaction.mockRejectedValue({ code: 'P2002' });
    prisma.idBusinessV2RenewalOperation.findUnique.mockResolvedValue(null);

    await expect(service.create(activationId, makeDto())).rejects.toThrow(
      new ConflictException('该续费记录或 ID 已有待处理操作，请刷新后核对')
    );
  });
});
