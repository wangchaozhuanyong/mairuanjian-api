import { Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AppleAccountStatusChecksService } from './apple-account-status-checks.service';

describe('AppleAccountStatusChecksService', () => {
  const now = new Date('2026-06-18T00:00:00.000Z');
  const accountId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const operator = {
    id: userId,
    username: 'admin',
    displayName: '管理员',
    roles: ['admin'],
    permissions: []
  };

  function createStatusCheck(overrides: Record<string, unknown> = {}) {
    return {
      id: '33333333-3333-4333-8333-333333333333',
      appleAccountId: accountId,
      checkType: 'manual',
      resultStatus: 'normal',
      balanceSnapshot: new Prisma.Decimal('50'),
      remark: '人工登录 Apple 官网确认',
      evidenceAttachmentId: null,
      operatorId: userId,
      createdAt: now,
      operator: {
        id: userId,
        username: 'admin',
        displayName: '管理员'
      },
      evidenceAttachment: null,
      ...overrides
    };
  }

  function createService() {
    const createdStatusCheck = createStatusCheck();
    const tx = {
      appleAccount: {
        findFirst: jest.fn().mockResolvedValue({ id: accountId }),
        update: jest.fn().mockResolvedValue({})
      },
      appleAccountStatusCheck: {
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve(
            createStatusCheck({
              checkType: data.checkType,
              resultStatus: data.resultStatus,
              balanceSnapshot: data.balanceSnapshot,
              remark: data.remark,
              evidenceAttachmentId: data.evidenceAttachmentId ?? null,
              operatorId: data.operatorId
            })
          )
        )
      }
    };
    const prisma = {
      $transaction: jest.fn((input: unknown) => {
        if (typeof input === 'function') {
          return input(tx);
        }
        return Promise.all(input as Promise<unknown>[]);
      }),
      appleAccount: {
        findFirst: jest.fn().mockResolvedValue({ id: accountId })
      },
      appleAccountStatusCheck: {
        findMany: jest.fn().mockResolvedValue([createdStatusCheck]),
        count: jest.fn().mockResolvedValue(1)
      }
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({})
    } as unknown as AuditLogsService;
    const notificationsService = {
      triggerEvent: jest.fn().mockResolvedValue({})
    } as unknown as NotificationsService;

    return {
      service: new AppleAccountStatusChecksService(prisma, auditLogsService, notificationsService),
      prisma,
      tx,
      auditLogsService,
      notificationsService
    };
  }

  it('rejects direct status checks without Apple official page evidence', async () => {
    const { service } = createService();

    await expect(
      service.create(
        accountId,
        {
          checkType: 'manual',
          resultStatus: 'normal',
          remark: '人工确认正常'
        },
        operator
      )
    ).rejects.toThrow('applePageEvidence from an Apple official page is required');
  });

  it('rejects direct status checks with non-Apple page evidence', async () => {
    const { service } = createService();

    await expect(
      service.create(
        accountId,
        {
          checkType: 'manual',
          resultStatus: 'normal',
          remark: '人工确认正常',
          applePageEvidence: {
            pageUrl: 'https://example.com/account',
            checkedAt: now.toISOString(),
            pageSummary: 'fake page'
          }
        },
        operator
      )
    ).rejects.toThrow('applePageEvidence.pageUrl must be an Apple official page URL');
  });

  it('rejects direct status checks with non-HTTPS Apple page evidence', async () => {
    const { service } = createService();

    await expect(
      service.create(
        accountId,
        {
          checkType: 'manual',
          resultStatus: 'normal',
          remark: '人工确认正常',
          applePageEvidence: {
            pageUrl: 'http://account.apple.com/account/manage',
            checkedAt: now.toISOString(),
            pageSummary: 'not secure Apple page'
          }
        },
        operator
      )
    ).rejects.toThrow('applePageEvidence.pageUrl must be an Apple official page URL');
  });

  it('rejects direct normal status checks whose evidence is still an Apple sign-in page', async () => {
    const { service } = createService();

    await expect(
      service.create(
        accountId,
        {
          checkType: 'manual',
          resultStatus: 'normal',
          remark: '人工确认正常',
          applePageEvidence: {
            pageUrl: 'https://account.apple.com/sign-in?state=secret-token',
            checkedAt: now.toISOString(),
            pageSummary: 'still on Apple sign-in page'
          }
        },
        operator
      )
    ).rejects.toThrow('applePageEvidence.pageUrl must be an Apple official page URL');
  });

  it('creates direct status checks only with sanitized Apple official page evidence', async () => {
    const { service, tx, auditLogsService } = createService();

    const result = await service.create(
      accountId,
      {
        checkType: 'manual',
        resultStatus: 'normal',
        balanceSnapshot: '50.0000',
        remark: '人工登录 Apple 官网确认',
        applePageEvidence: {
          pageUrl: 'https://account.apple.com/account/manage?session=secret-token',
          pageTitle: 'Apple Account',
          pageSummary: '已进入账号管理页，状态正常',
          checkedAt: now.toISOString()
        }
      },
      operator
    );

    expect(result.resultStatus).toBe('normal');
    expect(tx.appleAccountStatusCheck.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          resultStatus: 'normal',
          balanceSnapshot: expect.any(Prisma.Decimal),
          remark: expect.stringContaining('url=https://account.apple.com/account/manage')
        })
      })
    );
    expect(tx.appleAccountStatusCheck.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          remark: expect.not.stringContaining('secret-token')
        })
      })
    );
    expect(tx.appleAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: accountId },
        data: expect.objectContaining({
          status: 'normal',
          updatedByUserId: userId
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        afterData: expect.objectContaining({
          applePageEvidence: expect.objectContaining({
            pageUrl: 'https://account.apple.com/account/manage',
            checkedAt: now.toISOString()
          })
        })
      })
    );
  });
});
