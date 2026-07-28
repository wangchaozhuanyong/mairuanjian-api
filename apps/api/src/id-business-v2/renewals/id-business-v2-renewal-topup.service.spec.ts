import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IdBusinessV2ActivationStatusService } from '../activations/id-business-v2-activation-status.service';
import { IdBusinessV2RenewalTopupService } from './id-business-v2-renewal-topup.service';

const activationId = '11111111-1111-4111-8111-111111111111';
const accountId = '22222222-2222-4222-8222-222222222222';
const orderId = '33333333-3333-4333-8333-333333333333';
const dueAt = new Date('2026-07-30T12:00:00.000Z');
const evaluatedAt = new Date('2026-07-26T12:00:00.000Z');

describe('IdBusinessV2RenewalTopupService', () => {
  const tx = {
    idBusinessV2Activation: {
      findFirst: vi.fn()
    },
    idBusinessV2RenewalOperation: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn()
    },
    auditLog: {
      create: vi.fn()
    }
  };
  const prisma = {
    idBusinessV2Activation: {
      findFirst: vi.fn()
    }
  };
  const giftCardCreditService = {
    confirmCredit: vi.fn()
  };
  const service = new IdBusinessV2RenewalTopupService(
    prisma as never,
    new IdBusinessV2ActivationStatusService(),
    giftCardCreditService as never
  );

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(evaluatedAt);
    prisma.idBusinessV2Activation.findFirst.mockResolvedValue({
      id: activationId,
      orderId,
      accountId,
      status: 'active',
      dueAt,
      order: {
        orderNo: 'V220260726RENEW001'
      },
      account: {
        appleIdMasked: 'us***@example.com'
      }
    });
    tx.idBusinessV2Activation.findFirst.mockResolvedValue({
      id: activationId,
      orderId
    });
    tx.idBusinessV2RenewalOperation.findUnique.mockResolvedValue(null);
    tx.idBusinessV2RenewalOperation.findFirst.mockResolvedValue(null);
    tx.idBusinessV2RenewalOperation.create.mockImplementation(async ({ data }) => ({
      id: 'renewal-topup-operation-1',
      ...data,
      requestReason: null,
      workerAttemptCount: 0,
      workerStartedAt: null,
      workerFinishedAt: null,
      workerConfigFingerprint: null,
      workerErrorCode: null,
      workerMessage: null,
      workerResultPayload: null,
      createdAt: evaluatedAt,
      updatedAt: evaluatedAt
    }));
    tx.auditLog.create.mockResolvedValue({ id: 'audit-1' });
    const creditResult = {
      giftCard: {
        id: 'gift-card-1',
        codeMasked: 'ABCD****7890'
      },
      ledgerEntry: {
        id: 'ledger-1',
        balanceBefore: '20',
        balanceAfter: '30'
      },
      account: {
        id: accountId,
        appleIdMasked: 'us***@example.com',
        currentBalance: '30',
        balanceCostAmount: '75'
      },
      idempotentReplay: false
    };
    giftCardCreditService.confirmCredit.mockImplementation(
      async (_accountId, _dto, _operator, _auditContext, transactionHook) => {
        await transactionHook({
          tx,
          accountId,
          giftCardId: 'gift-card-1',
          ledgerEntryId: 'ledger-1',
          idempotentReplay: false
        });
        return creditResult;
      }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('validates an actionable renewal and delegates to the real gift-card transaction', async () => {
    const dto = {
      code: 'ABCD1234567890',
      faceValue: '10',
      exchangeRate: '2.5',
      supplierOptionId: '44444444-4444-4444-8444-444444444444',
      idempotencyKey: 'renewal-request-1234',
      remark: '人工核对完成'
    };

    const result = await service.confirmCredit(activationId, dto);

    expect(prisma.idBusinessV2Activation.findFirst).toHaveBeenCalledWith({
      where: {
        id: activationId,
        AND: [
          {
            AND: [
              {
                renewedBy: {
                  is: null
                }
              },
              {
                OR: [
                  { status: 'expired' },
                  {
                    status: 'active',
                    dueAt: {
                      not: null,
                      lte: new Date(evaluatedAt.getTime() + 7 * 24 * 60 * 60 * 1000)
                    }
                  }
                ]
              }
            ]
          }
        ]
      },
      select: expect.any(Object)
    });
    expect(giftCardCreditService.confirmCredit).toHaveBeenCalledWith(
      accountId,
      {
        ...dto,
        remark: `续费工作台：${activationId} / V220260726RENEW001；人工核对完成`
      },
      undefined,
      {
        source: 'renewal_workbench',
        activationId,
        orderId,
        orderNo: 'V220260726RENEW001'
      },
      expect.any(Function)
    );
    expect(result).toMatchObject({
      account: {
        currentBalance: '30'
      },
      renewal: {
        activationId,
        orderId,
        accountId,
        status: {
          code: 'due_within_7_days'
        }
      },
      executionBoundary: {
        systemLedgerCredited: true,
        appleOfficialTopupExecuted: false,
        appleWorkerRequired: true,
        workerOperationCreated: true,
        nextStep: 'waiting_apple_topup'
      },
      operation: {
        operationType: 'topup',
        status: 'waiting_worker',
        giftCardId: 'gift-card-1',
        appleOfficialExecuted: false
      }
    });
    expect(tx.idBusinessV2RenewalOperation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sourceActivationId: activationId,
        giftCardId: 'gift-card-1',
        accountId,
        operationType: 'topup',
        status: 'waiting_worker',
        appleOfficialExecuted: false
      })
    });
  });

  it('rejects a malformed or non-actionable renewal before any balance write', async () => {
    await expect(service.confirmCredit('not-a-uuid', {} as never)).rejects.toBeInstanceOf(
      BadRequestException
    );
    expect(prisma.idBusinessV2Activation.findFirst).not.toHaveBeenCalled();

    prisma.idBusinessV2Activation.findFirst.mockResolvedValue(null);
    await expect(service.confirmCredit(activationId, {} as never)).rejects.toBeInstanceOf(
      NotFoundException
    );
    expect(giftCardCreditService.confirmCredit).not.toHaveBeenCalled();
  });

  it('returns Decimal strings and no Apple or gift-card plaintext from the orchestration layer', async () => {
    giftCardCreditService.confirmCredit.mockImplementation(
      async (_accountId, _dto, _operator, _auditContext, transactionHook) => {
        await transactionHook({
          tx,
          accountId,
          giftCardId: 'gift-card-1',
          ledgerEntryId: 'ledger-1',
          idempotentReplay: false
        });
        return {
          giftCard: {
            id: 'gift-card-1',
            codeMasked: 'ABCD****7890',
            faceValue: new Prisma.Decimal('10').toString()
          },
          ledgerEntry: {
            id: 'ledger-1',
            balanceAfter: new Prisma.Decimal('30').toString()
          },
          account: {
            id: accountId,
            appleIdMasked: 'us***@example.com',
            currentBalance: new Prisma.Decimal('30').toString()
          },
          idempotentReplay: false
        };
      }
    );

    const result = await service.confirmCredit(activationId, {
      code: 'ABCD1234567890',
      faceValue: '10',
      exchangeRate: '2.5',
      supplierOptionId: '44444444-4444-4444-8444-444444444444',
      idempotencyKey: 'renewal-request-1234'
    });
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain('ABCD1234567890');
    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('Encrypted');
    expect(result.account.currentBalance).toBe('30');
  });
});
