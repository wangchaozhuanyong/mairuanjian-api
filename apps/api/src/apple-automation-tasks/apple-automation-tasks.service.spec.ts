import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { AppleAutomationTasksService } from './apple-automation-tasks.service';

describe('AppleAutomationTasksService', () => {
  const now = new Date('2026-06-18T00:00:00.000Z');
  const taskId = '11111111-1111-4111-8111-111111111111';
  const secondTaskId = '44444444-4444-4444-8444-444444444444';
  const batchId = '55555555-5555-4555-8555-555555555555';
  const appleAccountId = '22222222-2222-4222-8222-222222222222';
  const userId = '33333333-3333-4333-8333-333333333333';
  const attachmentId = '66666666-6666-4666-8666-666666666666';
  const giftCardRunId = '77777777-7777-4777-8777-777777777777';
  const giftCardRowId = '88888888-8888-4888-8888-888888888888';

  const operator = {
    id: userId,
    username: 'admin',
    displayName: '管理员',
    roles: ['admin'],
    permissions: []
  };

  function restoreEnvValue(key: string, value: string | undefined) {
    if (value === undefined) {
      delete process.env[key];
      return;
    }

    process.env[key] = value;
  }

  const accountRelation = {
    id: appleAccountId,
    appleId: 'apple.user@example.com',
    region: 'US',
    currency: 'USD',
    currentBalance: new Prisma.Decimal('50'),
    status: 'normal'
  };

  const taskBase = {
    id: taskId,
    batchId: null,
    taskType: 'check_balance',
    appleAccountId,
    customerId: null,
    serviceId: null,
    activationId: null,
    priority: 'medium',
    status: 'queued',
    inputPayloadEncrypted: null,
    resultPayload: null,
    screenshotAttachmentId: null,
    errorCode: null,
    errorMessage: null,
    createdByUserId: userId,
    startedAt: null,
    finishedAt: null,
    retryCount: 0,
    manualRequired: false,
    queueJobId: 'apple-check_balance-1',
    createdAt: now,
    updatedAt: now,
    appleAccount: accountRelation,
    customer: null,
    service: null,
    activation: null,
    screenshotAttachment: null,
    createdBy: {
      id: userId,
      username: 'admin',
      displayName: '管理员'
    },
    logs: []
  };

  function createService(taskOverrides: Record<string, unknown> = {}) {
    const appleAccountOverrides =
      typeof taskOverrides.appleAccount === 'object' && taskOverrides.appleAccount
        ? taskOverrides.appleAccount
        : {};
    const task = {
      ...taskBase,
      ...taskOverrides,
      appleAccount: {
        ...accountRelation,
        ...appleAccountOverrides
      }
    };
    const batch = {
      id: batchId,
      batchType: 'balance_check',
      status: 'queued',
      totalCount: 1,
      queuedCount: 1,
      runningCount: 0,
      successCount: 0,
      failedCount: 0,
      manualRequiredCount: 0,
      note: null,
      createdByUserId: userId,
      startedAt: now,
      finishedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: {
        id: userId,
        username: 'admin',
        displayName: '管理员'
      }
    };

    const tx = {
      appleAccount: {
        findFirst: jest.fn().mockResolvedValue({
          id: appleAccountId,
          currentBalance: new Prisma.Decimal('50'),
          currency: 'USD'
        }),
        update: jest.fn().mockResolvedValue({})
      },
      automationTaskBatch: {
        create: jest.fn().mockResolvedValue(batch)
      },
      automationTask: {
        create: jest.fn().mockResolvedValue(task),
        update: jest.fn().mockResolvedValue(task),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      appleOfficialPriceSnapshot: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 })
      },
      applePriceChangeReview: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 })
      },
      automationTaskLog: {
        create: jest.fn().mockResolvedValue({
          id: 'log-id',
          taskId,
          level: 'info',
          message: 'log',
          payload: null,
          screenshotAttachmentId: null,
          createdAt: now,
          screenshotAttachment: null
        })
      },
      appleAccountStatusCheck: {
        create: jest.fn().mockResolvedValue({})
      }
    };

    const prisma = {
      $transaction: jest.fn((input: unknown) => {
        if (typeof input === 'function') {
          return input(tx);
        }

        return Promise.all(input as Promise<unknown>[]);
      }),
      automationTask: {
        findUnique: jest.fn().mockResolvedValue(task),
        findMany: jest.fn().mockResolvedValue([task]),
        count: jest.fn().mockResolvedValue(1),
        groupBy: jest.fn().mockResolvedValue([
          { taskType: 'check_status', status: 'queued', _count: { _all: 1 } },
          { taskType: 'check_balance', status: 'failed', _count: { _all: 1 } }
        ]),
        update: jest.fn().mockResolvedValue(task),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      automationTaskBatch: {
        create: jest.fn().mockResolvedValue(batch),
        findUnique: jest.fn().mockResolvedValue(batch),
        update: jest.fn().mockResolvedValue({})
      },
      automationTaskLog: {
        create: jest.fn().mockResolvedValue({
          id: 'log-id',
          taskId,
          level: 'info',
          message: 'log',
          payload: null,
          screenshotAttachmentId: null,
          createdAt: now,
          screenshotAttachment: null
        }),
        findMany: jest.fn().mockResolvedValue([])
      },
      appleAccount: {
        findFirst: jest.fn().mockResolvedValue({
          id: appleAccountId,
          appleId: 'apple.user@example.com',
          passwordEncrypted: 'encrypted-apple-password',
          region: 'US',
          currentBalance: new Prisma.Decimal('50'),
          currency: 'USD',
          status: 'normal'
        }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: appleAccountId,
            appleId: 'apple.user@example.com',
            region: 'US',
            currentBalance: new Prisma.Decimal('50'),
            currency: 'USD',
            status: 'normal'
          }
        ]),
        update: jest.fn().mockResolvedValue({})
      },
      appleAccountStatusCheck: {
        create: jest.fn().mockResolvedValue({})
      },
      attachment: {
        findMany: jest.fn().mockResolvedValue([])
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
        upsert: jest.fn().mockImplementation(({ create, update }) =>
          Promise.resolve({
            id: 'system-parameter-id',
            key: create?.key ?? 'system-parameter-key',
            value: create?.value ?? update?.value ?? {},
            group: create?.group ?? update?.group ?? 'default',
            remark: create?.remark ?? update?.remark ?? null,
            updatedByUserId: create?.updatedByUserId ?? update?.updatedByUserId ?? null,
            createdAt: now,
            updatedAt: now
          })
        )
      }
    } as unknown as PrismaService;

    const auditLogsService = {
      create: jest.fn().mockResolvedValue({})
    } as unknown as AuditLogsService;

    const fieldEncryptionService = {
      encrypt: jest.fn().mockReturnValue('encrypted-input-payload'),
      decrypt: jest.fn(),
      hash: jest.fn((value: string | null | undefined) =>
        value ? `hash-${value.trim().length}` : null
      )
    } as unknown as FieldEncryptionService;

    return {
      service: new AppleAutomationTasksService(prisma, auditLogsService, fieldEncryptionService),
      prisma,
      tx,
      auditLogsService,
      fieldEncryptionService,
      task
    };
  }

  it('applies whitelisted automation task list sorting', async () => {
    const { service, prisma } = createService();

    await service.list({
      page: '1',
      pageSize: '20',
      sortBy: 'finishedAt',
      sortOrder: 'asc'
    });

    expect(prisma.automationTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ finishedAt: 'asc' }, { createdAt: 'desc' }]
      })
    );
    expect(prisma.automationTask.count).toHaveBeenCalled();
  });

  it('caches workbench status briefly and invalidates it after task creation', async () => {
    const { service, prisma } = createService();

    const first = await service.workbenchStatus();
    const second = await service.workbenchStatus();

    expect(second).toBe(first);
    expect(prisma.automationTask.groupBy).toHaveBeenCalledTimes(1);

    await service.create(
      {
        taskType: 'check_balance',
        appleAccountId,
        priority: 'medium'
      },
      operator
    );

    const refreshed = await service.workbenchStatus();

    expect(refreshed).not.toBe(first);
    expect(prisma.automationTask.groupBy).toHaveBeenCalledTimes(2);
  });

  it('creates a queued automation task with encrypted input payload and audit log', async () => {
    const previousCommand = process.env.APPLE_BALANCE_WORKER_COMMAND;
    const previousArgs = process.env.APPLE_BALANCE_WORKER_ARGS;
    process.env.APPLE_BALANCE_WORKER_COMMAND = 'node';
    process.env.APPLE_BALANCE_WORKER_ARGS = '[]';
    const { service, tx, auditLogsService, fieldEncryptionService } = createService();

    try {
      const result = await service.create(
        {
          taskType: 'check_balance',
          appleAccountId,
          priority: 'high',
          inputPayload: {
            verificationCode: '123456'
          }
        },
        operator
      );

      expect(result.status).toBe('queued');
      expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith(
        JSON.stringify({ verificationCode: '123456' })
      );
      expect(tx.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskType: 'check_balance',
            appleAccountId,
            priority: 'high',
            status: 'queued',
            inputPayloadEncrypted: 'encrypted-input-payload',
            createdByUserId: userId
          })
        })
      );
      expect(tx.automationTaskLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            level: 'info',
            message: '自动化任务已创建并进入队列'
          })
        })
      );
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'apple_automation_task.create',
          objectType: 'automation_task',
          objectId: taskId
        })
      );
      expect(JSON.stringify((auditLogsService.create as jest.Mock).mock.calls[0][0])).not.toContain(
        '123456'
      );
    } finally {
      restoreEnvValue('APPLE_BALANCE_WORKER_COMMAND', previousCommand);
      restoreEnvValue('APPLE_BALANCE_WORKER_ARGS', previousArgs);
    }
  });

  it('creates check_balance as manual verification when the balance worker is missing', async () => {
    const previousCommand = process.env.APPLE_BALANCE_WORKER_COMMAND;
    const previousArgs = process.env.APPLE_BALANCE_WORKER_ARGS;
    const previousDisabled = process.env.APPLE_BALANCE_WORKER_DISABLED;
    delete process.env.APPLE_BALANCE_WORKER_COMMAND;
    delete process.env.APPLE_BALANCE_WORKER_ARGS;
    process.env.APPLE_BALANCE_WORKER_DISABLED = 'true';
    const { service, tx } = createService({
      status: 'waiting_manual_verify',
      manualRequired: true,
      errorCode: 'apple_balance_worker_required'
    });

    try {
      await service.create(
        {
          taskType: 'check_balance',
          appleAccountId,
          priority: 'high'
        },
        operator
      );

      expect(tx.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskType: 'check_balance',
            status: 'waiting_manual_verify',
            manualRequired: true,
            errorCode: 'apple_balance_worker_required',
            errorMessage:
              'Apple ID 余额查询必须配置 Apple 余额 Worker 登录 Apple 官网读取，系统快照不能作为实时余额结果',
            resultPayload: expect.objectContaining({
              source: 'system_snapshot',
              workerStatus: 'blocked_by_missing_worker',
              requiredAction: 'configure_apple_balance_worker_or_manual_official_check'
            })
          })
        })
      );
      expect(tx.automationTaskLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            level: 'warning',
            message: 'Apple 余额 Worker 未配置；已保留系统余额快照并转人工确认'
          })
        })
      );
    } finally {
      restoreEnvValue('APPLE_BALANCE_WORKER_COMMAND', previousCommand);
      restoreEnvValue('APPLE_BALANCE_WORKER_ARGS', previousArgs);
      restoreEnvValue('APPLE_BALANCE_WORKER_DISABLED', previousDisabled);
    }
  });

  it('creates high-risk Apple actions as manual verification when the action worker is missing', async () => {
    const previousCommand = process.env.APPLE_ACTION_WORKER_COMMAND;
    const previousArgs = process.env.APPLE_ACTION_WORKER_ARGS;
    const previousDisabled = process.env.APPLE_ACTION_WORKER_DISABLED;
    delete process.env.APPLE_ACTION_WORKER_COMMAND;
    delete process.env.APPLE_ACTION_WORKER_ARGS;
    process.env.APPLE_ACTION_WORKER_DISABLED = 'true';
    const { service, tx } = createService({
      taskType: 'topup',
      status: 'waiting_manual_verify',
      manualRequired: true,
      errorCode: 'apple_action_worker_required'
    });

    try {
      await service.create(
        {
          taskType: 'topup',
          appleAccountId,
          priority: 'high'
        },
        operator
      );

      expect(tx.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskType: 'topup',
            status: 'waiting_manual_verify',
            manualRequired: true,
            errorCode: 'apple_action_worker_required',
            errorMessage: 'Apple 高风险动作必须配置 Apple 动作 Worker 执行，未配置时只能人工处理',
            resultPayload: expect.objectContaining({
              source: 'apple_action_worker_required',
              workerStatus: 'blocked_by_missing_worker',
              requiredAction: 'configure_apple_action_worker_or_manual_official_action'
            })
          })
        })
      );
      expect(tx.automationTaskLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            level: 'warning',
            message: 'Apple 动作 Worker 未配置；高风险动作已转人工确认'
          })
        })
      );
    } finally {
      restoreEnvValue('APPLE_ACTION_WORKER_COMMAND', previousCommand);
      restoreEnvValue('APPLE_ACTION_WORKER_ARGS', previousArgs);
      restoreEnvValue('APPLE_ACTION_WORKER_DISABLED', previousDisabled);
    }
  });

  it('saves gift card query accounts with encrypted credentials and sanitized audit logs', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService();

    const result = await service.saveGiftCardQueryAccounts(
      {
        accounts: [
          {
            appleId: 'apple.user@example.com',
            password: 'secret-pass',
            status: 'ready',
            remark: '主查询账号'
          }
        ]
      },
      operator
    );

    expect(result.maxAccounts).toBe(5);
    expect(result.items).toEqual([
      expect.objectContaining({
        appleIdMasked: 'ap********@example.com',
        passwordSaved: true,
        status: 'ready',
        remark: '主查询账号'
      })
    ]);
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith('apple.user@example.com');
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith('secret-pass');
    expect(fieldEncryptionService.hash).toHaveBeenCalledWith('apple.user@example.com');
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'apple_gift_card_query_accounts' },
        update: expect.objectContaining({
          group: 'apple_gift_card_automation',
          updatedByUserId: userId
        }),
        create: expect.objectContaining({
          key: 'apple_gift_card_query_accounts',
          group: 'apple_gift_card_automation',
          updatedByUserId: userId
        })
      })
    );
    const upsertPayload = JSON.stringify(
      (prisma.systemParameter.upsert as jest.Mock).mock.calls[0][0]
    );
    const auditPayload = JSON.stringify((auditLogsService.create as jest.Mock).mock.calls[0][0]);
    expect(upsertPayload).not.toContain('secret-pass');
    expect(upsertPayload).not.toContain('apple.user@example.com');
    expect(auditPayload).not.toContain('secret-pass');
    expect(auditPayload).not.toContain('apple.user@example.com');
  });

  it('rejects more than five gift card query accounts', async () => {
    const { service, prisma } = createService();

    await expect(
      service.saveGiftCardQueryAccounts({
        accounts: Array.from({ length: 6 }, (_, index) => ({
          appleId: `apple${index}@example.com`,
          password: 'secret-pass'
        }))
      })
    ).rejects.toThrow('accounts cannot exceed 5 items');
    expect(prisma.systemParameter.upsert).not.toHaveBeenCalled();
  });

  it('lists gift card query accounts without exposing encrypted credentials', async () => {
    const { service, prisma } = createService();
    (prisma.systemParameter.findUnique as jest.Mock).mockResolvedValue({
      id: 'gift-card-query-accounts',
      key: 'apple_gift_card_query_accounts',
      value: {
        version: 1,
        accounts: [
          {
            id: 'gift-card-account-1',
            appleIdEncrypted: 'encrypted-apple-id',
            appleIdHash: 'hash-22',
            appleIdMasked: 'ap********@example.com',
            passwordEncrypted: 'encrypted-password',
            status: 'ready',
            remark: '主查询账号',
            createdAt: now.toISOString(),
            updatedAt: now.toISOString()
          }
        ]
      },
      group: 'apple_gift_card_automation',
      remark: 'Apple 礼品卡余额查询长期登录账号池',
      updatedByUserId: null,
      createdAt: now,
      updatedAt: now
    });

    const result = await service.listGiftCardQueryAccounts();

    expect(result).toEqual({
      maxAccounts: 5,
      updatedAt: now.toISOString(),
      items: [
        {
          id: 'gift-card-account-1',
          appleIdMasked: 'ap********@example.com',
          passwordSaved: true,
          status: 'ready',
          remark: '主查询账号',
          updatedAt: now.toISOString()
        }
      ]
    });
    expect(JSON.stringify(result)).not.toContain('encrypted-password');
    expect(JSON.stringify(result)).not.toContain('encrypted-apple-id');
  });

  it('creates a gift card balance check run from uploaded image attachments', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService();
    (fieldEncryptionService.decrypt as jest.Mock).mockImplementation((value: string | null) => {
      if (value === 'encrypted-input-payload') return 'XABC123456789';
      if (value === 'encrypted-apple-id') return 'apple.user@example.com';
      if (value === 'encrypted-password') return 'secret-pass';
      return null;
    });
    (prisma.systemParameter.findUnique as jest.Mock).mockImplementation(({ where }) => {
      if (where.key === 'apple_gift_card_query_accounts') {
        return Promise.resolve({
          id: 'gift-card-query-accounts',
          key: 'apple_gift_card_query_accounts',
          value: {
            version: 1,
            accounts: [
              {
                id: 'gift-card-account-1',
                appleIdEncrypted: 'encrypted-apple-id',
                appleIdHash: 'hash-22',
                appleIdMasked: 'ap********@example.com',
                passwordEncrypted: 'encrypted-password',
                status: 'ready',
                remark: '主查询账号',
                createdAt: now.toISOString(),
                updatedAt: now.toISOString()
              }
            ]
          },
          group: 'apple_gift_card_automation',
          remark: 'Apple 礼品卡余额查询长期登录账号池',
          updatedByUserId: null,
          createdAt: now,
          updatedAt: now
        });
      }

      return Promise.resolve(null);
    });
    (prisma.attachment.findMany as jest.Mock).mockResolvedValue([
      {
        id: attachmentId,
        originalName: 'XABC123456789.jpg',
        mimeType: 'image/jpeg',
        storageKey: 'gift-card-photo.jpg'
      }
    ]);

    const result = await service.createGiftCardBalanceCheck(
      {
        attachmentIds: [attachmentId]
      },
      operator
    );

    expect(result.accountCount).toBe(1);
    expect(result.imageCount).toBe(1);
    expect(result.status).toBe('manual_required');
    expect(result.rows[0]).toEqual(
      expect.objectContaining({
        attachmentId,
        fileName: '****6789.jpg',
        extractedCode: '****6789',
        assignedAppleId: 'ap********@example.com',
        status: 'manual_required',
        message: '礼品卡余额查询执行器未配置；已识别卡码和查询账号，请配置执行器后在本页重试'
      })
    );
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith('XABC123456789');
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'apple_gift_card_balance_check_runs' },
        update: expect.objectContaining({
          group: 'apple_gift_card_automation',
          updatedByUserId: userId
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'apple_automation_task.gift_card_balance_check.create',
        objectType: 'system_parameter'
      })
    );
    expect(JSON.stringify((auditLogsService.create as jest.Mock).mock.calls[0][0])).not.toContain(
      'encrypted-password'
    );
    expect(
      JSON.stringify((prisma.systemParameter.upsert as jest.Mock).mock.calls[0][0])
    ).not.toContain('XABC123456789');
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'apple_automation_task.gift_card_balance_check.run_skipped'
      })
    );
  });

  it('runs the configured gift card balance query command and stores sanitized results', async () => {
    const previousCommand = process.env.APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND;
    const previousArgs = process.env.APPLE_GIFT_CARD_BALANCE_QUERY_ARGS;
    process.env.APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND = process.execPath;
    process.env.APPLE_GIFT_CARD_BALANCE_QUERY_ARGS = JSON.stringify([
      '-e',
      [
        "let input = '';",
        "process.stdin.on('data', (chunk) => { input += chunk; });",
        "process.stdin.on('end', () => {",
        'const data = JSON.parse(input);',
        'const row = data.rows[0];',
        'const account = data.accounts[0];',
        'process.stdout.write(JSON.stringify({ rows: [{ rowId: row.id, status: "success", balance: "25.00", currency: "usd", applePageEvidence: { pageUrl: "https://secure.store.apple.com/shop/giftcard/balance?session=secret", pageTitle: "Apple Gift Card Balance", pageSummary: `ok ${row.giftCardCode} ${account.appleId}`, checkedAt: new Date().toISOString() }, message: `ok ${row.giftCardCode} ${account.appleId}` }] }));',
        '});'
      ].join('')
    ]);
    const { service, prisma, fieldEncryptionService } = createService();
    (fieldEncryptionService.decrypt as jest.Mock).mockImplementation((value: string | null) => {
      if (value === 'encrypted-input-payload') return 'XABC123456789';
      if (value === 'encrypted-apple-id') return 'apple.user@example.com';
      if (value === 'encrypted-password') return 'secret-pass';
      return null;
    });
    (prisma.systemParameter.findUnique as jest.Mock).mockImplementation(({ where }) => {
      if (where.key === 'apple_gift_card_query_accounts') {
        return Promise.resolve({
          id: 'gift-card-query-accounts',
          key: 'apple_gift_card_query_accounts',
          value: {
            version: 1,
            accounts: [
              {
                id: 'gift-card-account-1',
                appleIdEncrypted: 'encrypted-apple-id',
                appleIdHash: 'hash-22',
                appleIdMasked: 'ap********@example.com',
                passwordEncrypted: 'encrypted-password',
                status: 'ready',
                remark: '主查询账号',
                createdAt: now.toISOString(),
                updatedAt: now.toISOString()
              }
            ]
          },
          group: 'apple_gift_card_automation',
          remark: 'Apple 礼品卡余额查询长期登录账号池',
          updatedByUserId: null,
          createdAt: now,
          updatedAt: now
        });
      }

      return Promise.resolve(null);
    });
    (prisma.attachment.findMany as jest.Mock).mockResolvedValue([
      {
        id: attachmentId,
        originalName: 'XABC123456789.jpg',
        mimeType: 'image/jpeg',
        storageKey: 'gift-card-photo.jpg'
      }
    ]);

    try {
      const result = await service.createGiftCardBalanceCheck(
        {
          attachmentIds: [attachmentId]
        },
        operator
      );

      expect(result.status).toBe('completed');
      expect(result.rows[0]).toEqual(
        expect.objectContaining({
          extractedCode: '****6789',
          status: 'success',
          balance: '25',
          currency: 'USD',
          message: 'ok [已脱敏] [已脱敏]',
          applePageEvidence: expect.objectContaining({
            pageUrl: 'https://secure.store.apple.com/shop/giftcard/balance',
            pageTitle: 'Apple Gift Card Balance',
            pageSummary: 'ok [已脱敏] [已脱敏]'
          })
        })
      );
      expect(JSON.stringify((prisma.systemParameter.upsert as jest.Mock).mock.calls)).not.toContain(
        'XABC123456789'
      );
      expect(JSON.stringify((prisma.systemParameter.upsert as jest.Mock).mock.calls)).not.toContain(
        'apple.user@example.com'
      );
    } finally {
      restoreEnvValue('APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND', previousCommand);
      restoreEnvValue('APPLE_GIFT_CARD_BALANCE_QUERY_ARGS', previousArgs);
    }
  });

  it('does not mark gift card balance query success without Apple official page evidence', async () => {
    const previousCommand = process.env.APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND;
    const previousArgs = process.env.APPLE_GIFT_CARD_BALANCE_QUERY_ARGS;
    process.env.APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND = process.execPath;
    process.env.APPLE_GIFT_CARD_BALANCE_QUERY_ARGS = JSON.stringify([
      '-e',
      [
        "let input = '';",
        "process.stdin.on('data', (chunk) => { input += chunk; });",
        "process.stdin.on('end', () => {",
        'const data = JSON.parse(input);',
        'const row = data.rows[0];',
        'process.stdout.write(JSON.stringify({ rows: [{ rowId: row.id, status: "success", balance: "25.00", currency: "usd", message: "ok" }] }));',
        '});'
      ].join('')
    ]);
    const { service, prisma, fieldEncryptionService } = createService();
    (fieldEncryptionService.decrypt as jest.Mock).mockImplementation((value: string | null) => {
      if (value === 'encrypted-input-payload') return 'XABC123456789';
      if (value === 'encrypted-apple-id') return 'apple.user@example.com';
      if (value === 'encrypted-password') return 'secret-pass';
      return null;
    });
    (prisma.systemParameter.findUnique as jest.Mock).mockImplementation(({ where }) => {
      if (where.key === 'apple_gift_card_query_accounts') {
        return Promise.resolve({
          id: 'gift-card-query-accounts',
          key: 'apple_gift_card_query_accounts',
          value: {
            version: 1,
            accounts: [
              {
                id: 'gift-card-account-1',
                appleIdEncrypted: 'encrypted-apple-id',
                appleIdHash: 'hash-22',
                appleIdMasked: 'ap********@example.com',
                passwordEncrypted: 'encrypted-password',
                status: 'ready',
                remark: '主查询账号',
                createdAt: now.toISOString(),
                updatedAt: now.toISOString()
              }
            ]
          },
          group: 'apple_gift_card_automation',
          remark: 'Apple 礼品卡余额查询长期登录账号池',
          updatedByUserId: null,
          createdAt: now,
          updatedAt: now
        });
      }

      return Promise.resolve(null);
    });
    (prisma.attachment.findMany as jest.Mock).mockResolvedValue([
      {
        id: attachmentId,
        originalName: 'XABC123456789.jpg',
        mimeType: 'image/jpeg',
        storageKey: 'gift-card-photo.jpg'
      }
    ]);

    try {
      const result = await service.createGiftCardBalanceCheck(
        {
          attachmentIds: [attachmentId]
        },
        operator
      );

      expect(result.status).toBe('failed');
      expect(result.rows[0]).toEqual(
        expect.objectContaining({
          status: 'failed',
          balance: '-',
          currency: '-',
          applePageEvidence: null,
          message: '礼品卡余额查询执行器返回成功但缺少 Apple 官方页面证据'
        })
      );
    } finally {
      restoreEnvValue('APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND', previousCommand);
      restoreEnvValue('APPLE_GIFT_CARD_BALANCE_QUERY_ARGS', previousArgs);
    }
  });

  it('normalizes legacy completed gift card runs with failed rows back to failed', () => {
    const { service } = createService();
    const runs = (
      service as unknown as {
        readStoredGiftCardBalanceCheckRuns(value: unknown): Array<{ status: string }>;
      }
    ).readStoredGiftCardBalanceCheckRuns({
      runs: [
        {
          id: giftCardRunId,
          status: 'completed',
          accountCount: 1,
          imageCount: 1,
          createdAt: now.toISOString(),
          rows: [
            {
              id: giftCardRowId,
              attachmentId,
              fileName: '****6789.jpg',
              extractedCode: '****6789',
              giftCardCodeEncrypted: 'encrypted-input-payload',
              giftCardCodeHash: 'hash-11',
              giftCardCodeTail: '6789',
              assignedAccountId: 'gift-card-account-1',
              assignedAppleIdMasked: 'ap********@example.com',
              status: 'failed',
              balance: '-',
              currency: '-',
              message: '礼品卡余额查询执行器返回成功但缺少 Apple 官方页面证据'
            }
          ]
        }
      ]
    });

    expect(runs[0]?.status).toBe('failed');
  });

  it('keeps gift card image rows pending when OCR is disabled and no code is found', async () => {
    const previousOcrEnabled = process.env.APPLE_GIFT_CARD_OCR_ENABLED;
    process.env.APPLE_GIFT_CARD_OCR_ENABLED = 'false';
    const { service, prisma } = createService();
    (prisma.systemParameter.findUnique as jest.Mock).mockImplementation(({ where }) => {
      if (where.key === 'apple_gift_card_query_accounts') {
        return Promise.resolve({
          id: 'gift-card-query-accounts',
          key: 'apple_gift_card_query_accounts',
          value: {
            version: 1,
            accounts: [
              {
                id: 'gift-card-account-1',
                appleIdEncrypted: 'encrypted-apple-id',
                appleIdHash: 'hash-22',
                appleIdMasked: 'ap********@example.com',
                passwordEncrypted: 'encrypted-password',
                status: 'ready',
                remark: '主查询账号',
                createdAt: now.toISOString(),
                updatedAt: now.toISOString()
              }
            ]
          },
          group: 'apple_gift_card_automation',
          remark: 'Apple 礼品卡余额查询长期登录账号池',
          updatedByUserId: null,
          createdAt: now,
          updatedAt: now
        });
      }

      return Promise.resolve(null);
    });
    (prisma.attachment.findMany as jest.Mock).mockResolvedValue([
      {
        id: attachmentId,
        originalName: 'gift-card-photo.jpg',
        mimeType: 'image/jpeg',
        storageKey: 'gift-card-photo.jpg'
      }
    ]);

    try {
      const result = await service.createGiftCardBalanceCheck(
        {
          attachmentIds: [attachmentId]
        },
        operator
      );

      expect(result.status).toBe('manual_required');
      expect(result.rows[0]).toEqual(
        expect.objectContaining({
          fileName: 'gift-card-photo.jpg',
          extractedCode: '待识别',
          status: 'pending_ocr',
          message: '图片已保存并分配查询账号，OCR 未启用，请在结果表补录礼品卡代码'
        })
      );
    } finally {
      restoreEnvValue('APPLE_GIFT_CARD_OCR_ENABLED', previousOcrEnabled);
    }
  });

  it('tries gift card image OCR by default when no explicit OCR switch is set', async () => {
    const previousOcrEnabled = process.env.APPLE_GIFT_CARD_OCR_ENABLED;
    delete process.env.APPLE_GIFT_CARD_OCR_ENABLED;
    const { service, prisma } = createService();
    (prisma.systemParameter.findUnique as jest.Mock).mockImplementation(({ where }) => {
      if (where.key === 'apple_gift_card_query_accounts') {
        return Promise.resolve({
          id: 'gift-card-query-accounts',
          key: 'apple_gift_card_query_accounts',
          value: {
            version: 1,
            accounts: [
              {
                id: 'gift-card-account-1',
                appleIdEncrypted: 'encrypted-apple-id',
                appleIdHash: 'hash-22',
                appleIdMasked: 'ap********@example.com',
                passwordEncrypted: 'encrypted-password',
                status: 'ready',
                remark: '主查询账号',
                createdAt: now.toISOString(),
                updatedAt: now.toISOString()
              }
            ]
          },
          group: 'apple_gift_card_automation',
          remark: 'Apple 礼品卡余额查询长期登录账号池',
          updatedByUserId: null,
          createdAt: now,
          updatedAt: now
        });
      }

      return Promise.resolve(null);
    });
    (prisma.attachment.findMany as jest.Mock).mockResolvedValue([
      {
        id: attachmentId,
        originalName: 'gift-card-photo.jpg',
        mimeType: 'image/jpeg',
        storageKey: 'missing-gift-card-photo.jpg'
      }
    ]);

    try {
      const result = await service.createGiftCardBalanceCheck(
        {
          attachmentIds: [attachmentId]
        },
        operator
      );

      expect(result.rows[0]).toEqual(
        expect.objectContaining({
          status: 'pending_ocr',
          message:
            '图片已保存并分配查询账号，OCR 找不到图片文件，请检查附件存储或在结果表补录礼品卡代码'
        })
      );
    } finally {
      restoreEnvValue('APPLE_GIFT_CARD_OCR_ENABLED', previousOcrEnabled);
    }
  });

  it('updates a gift card balance check row with an encrypted manually entered code', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService();
    (fieldEncryptionService.decrypt as jest.Mock).mockImplementation((value: string | null) => {
      if (value === 'encrypted-input-payload') return 'XABC1234567890';
      if (value === 'encrypted-apple-id') return 'apple.user@example.com';
      if (value === 'encrypted-password') return 'secret-pass';
      return null;
    });
    (prisma.systemParameter.findUnique as jest.Mock).mockImplementation(({ where }) => {
      if (where.key === 'apple_gift_card_balance_check_runs') {
        return Promise.resolve({
          id: 'gift-card-balance-check-runs',
          key: 'apple_gift_card_balance_check_runs',
          value: {
            version: 1,
            runs: [
              {
                id: giftCardRunId,
                status: 'manual_required',
                accountCount: 1,
                imageCount: 1,
                rows: [
                  {
                    id: giftCardRowId,
                    attachmentId,
                    fileName: 'gift-card-photo.jpg',
                    extractedCode: '待识别',
                    giftCardCodeEncrypted: null,
                    giftCardCodeHash: null,
                    giftCardCodeTail: null,
                    assignedAccountId: 'gift-card-account-1',
                    assignedAppleIdMasked: 'ap********@example.com',
                    status: 'pending_ocr',
                    balance: '-',
                    currency: '-',
                    message: '图片已保存并分配查询账号，OCR 未启用，请在结果表补录礼品卡代码'
                  }
                ],
                createdAt: now.toISOString(),
                createdByUserId: userId
              }
            ]
          },
          group: 'apple_gift_card_automation',
          remark: 'Apple 礼品卡余额查询批次记录',
          updatedByUserId: null,
          createdAt: now,
          updatedAt: now
        });
      }

      if (where.key === 'apple_gift_card_query_accounts') {
        return Promise.resolve({
          id: 'gift-card-query-accounts',
          key: 'apple_gift_card_query_accounts',
          value: {
            version: 1,
            accounts: [
              {
                id: 'gift-card-account-1',
                appleIdEncrypted: 'encrypted-apple-id',
                appleIdHash: 'hash-22',
                appleIdMasked: 'ap********@example.com',
                passwordEncrypted: 'encrypted-password',
                status: 'ready',
                remark: '主查询账号',
                createdAt: now.toISOString(),
                updatedAt: now.toISOString()
              }
            ]
          },
          group: 'apple_gift_card_automation',
          remark: 'Apple 礼品卡余额查询长期登录账号池',
          updatedByUserId: null,
          createdAt: now,
          updatedAt: now
        });
      }

      return Promise.resolve(null);
    });

    const result = await service.updateGiftCardBalanceCheckRow(
      giftCardRunId,
      giftCardRowId,
      {
        extractedCode: 'xabc 1234 567890'
      },
      operator
    );

    expect(result.status).toBe('manual_required');
    expect(result.rows[0]).toEqual(
      expect.objectContaining({
        extractedCode: '****7890',
        status: 'manual_required',
        message: '礼品卡余额查询执行器未配置；已识别卡码和查询账号，请配置执行器后在本页重试'
      })
    );
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith('XABC1234567890');
    expect(fieldEncryptionService.hash).toHaveBeenCalledWith('XABC1234567890');
    expect(
      JSON.stringify((prisma.systemParameter.upsert as jest.Mock).mock.calls[0][0])
    ).not.toContain('XABC1234567890');
    expect(JSON.stringify((auditLogsService.create as jest.Mock).mock.calls)).not.toContain(
      'XABC1234567890'
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'apple_automation_task.gift_card_balance_check.row.update_code',
        afterData: expect.objectContaining({
          giftCardCodeTail: '7890'
        })
      })
    );
  });

  it('rejects gift card balance checks when the query account pool is empty', async () => {
    const { service, prisma } = createService();

    await expect(
      service.createGiftCardBalanceCheck({ attachmentIds: [attachmentId] }, operator)
    ).rejects.toThrow('Gift card query accounts are not configured');
    expect(prisma.attachment.findMany).not.toHaveBeenCalled();
  });

  it('creates batch Apple web status check tasks with matching region gateway plan', async () => {
    const previousGatewayRegions = process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS;
    process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS = 'US';
    const { service, tx, auditLogsService, fieldEncryptionService } = createService();

    (tx.automationTask.create as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...taskBase,
        ...data,
        resultPayload: data.resultPayload,
        appleAccount: accountRelation
      })
    );

    try {
      const result = await service.batchStatusCheck(
        {
          appleAccountIds: [appleAccountId],
          priority: 'high',
          note: '日常批量检查'
        },
        operator
      );

      expect(result.createdCount).toBe(1);
      expect(result.queuedCount).toBe(1);
      expect(result.manualRequiredCount).toBe(0);
      expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith(
        expect.stringContaining('apple_web_status_check')
      );
      expect(tx.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskType: 'check_status',
            appleAccountId,
            priority: 'high',
            status: 'queued',
            manualRequired: false,
            errorCode: null
          })
        })
      );
      expect(tx.automationTaskLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            level: 'info',
            message: 'Apple 官网状态检查任务已按账号地区进入队列'
          })
        })
      );
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'apple_automation_task.batch_status_check'
        })
      );
    } finally {
      restoreEnvValue('APPLE_WEB_CHECK_GATEWAY_REGIONS', previousGatewayRegions);
    }
  });

  it('moves batch Apple web status checks to manual verification when region gateway is missing', async () => {
    const previousGatewayRegions = process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS;
    process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS = '';
    const { service, tx } = createService();

    (tx.automationTask.create as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...taskBase,
        ...data,
        resultPayload: data.resultPayload,
        appleAccount: accountRelation
      })
    );

    try {
      const result = await service.batchStatusCheck(
        {
          appleAccountIds: [appleAccountId],
          priority: 'medium'
        },
        operator
      );

      expect(result.createdCount).toBe(1);
      expect(result.queuedCount).toBe(0);
      expect(result.manualRequiredCount).toBe(1);
      expect(tx.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'waiting_manual_verify',
            manualRequired: true,
            errorCode: 'gateway_region_not_configured'
          })
        })
      );
      expect(tx.automationTaskLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            level: 'warning',
            message: 'Apple 官网状态检查缺少同国家出口 IP，已转人工验证'
          })
        })
      );
    } finally {
      restoreEnvValue('APPLE_WEB_CHECK_GATEWAY_REGIONS', previousGatewayRegions);
    }
  });

  it('uses synced Apple web gateway nodes before environment fallback', async () => {
    const previousGatewayRegions = process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS;
    process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS = '';
    const { service, prisma, tx } = createService();

    (prisma.systemParameter.findUnique as jest.Mock).mockResolvedValue({
      id: 'gateway-nodes',
      key: 'apple_web_gateway_nodes',
      value: {
        items: [
          {
            id: 'awg_us_1',
            name: 'US Los Angeles',
            countryCode: 'US',
            protocol: 'trojan',
            status: 'available',
            rawEncrypted: 'encrypted-node'
          }
        ],
        syncedAt: '2026-06-18T00:00:00.000Z',
        sourceHash: 'hash'
      },
      group: 'apple_web_gateway',
      remark: 'Apple 官网检查 Worker 节点池',
      updatedByUserId: null,
      createdAt: now,
      updatedAt: now
    });
    (tx.automationTask.create as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...taskBase,
        ...data,
        resultPayload: data.resultPayload,
        appleAccount: accountRelation
      })
    );

    try {
      const result = await service.batchStatusCheck(
        {
          appleAccountIds: [appleAccountId],
          priority: 'medium',
          gatewayRegion: 'US'
        },
        operator
      );

      expect(result.queuedCount).toBe(1);
      expect(result.manualRequiredCount).toBe(0);
      expect(tx.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'queued',
            manualRequired: false,
            resultPayload: expect.objectContaining({
              executionPlan: expect.objectContaining({
                gatewayConfigured: true,
                gatewayProfileCode: 'awg_us_1',
                gatewayNodeId: 'awg_us_1',
                gatewayNodeName: 'US Los Angeles',
                gatewayNodeCandidates: [
                  {
                    id: 'awg_us_1',
                    name: 'US Los Angeles',
                    countryCode: 'US',
                    status: 'available'
                  }
                ]
              })
            })
          })
        })
      );
    } finally {
      restoreEnvValue('APPLE_WEB_CHECK_GATEWAY_REGIONS', previousGatewayRegions);
    }
  });

  it('returns web check gateway candidates without exposing encrypted proxy config', async () => {
    const { service, prisma, fieldEncryptionService } = createService({
      taskType: 'check_status',
      inputPayloadEncrypted: 'encrypted-web-check-input'
    });
    (fieldEncryptionService.decrypt as jest.Mock).mockReturnValue(
      JSON.stringify({
        executionPlan: {
          adapterVersion: 'apple-web-v1',
          accountRegion: 'US',
          exitCountry: 'US',
          countryCode: 'US',
          locale: 'en-US',
          timezone: 'America/Los_Angeles',
          appleCountryUrl: 'https://www.apple.com/',
          appleAccountSignInUrl: 'https://account.apple.com/sign-in',
          gatewayProfileCode: 'awg_us_1',
          gatewayNodeId: 'awg_us_1',
          gatewayNodeName: 'US Los Angeles',
          gatewayNodeCandidates: [
            {
              id: 'awg_us_1',
              name: 'US Los Angeles',
              countryCode: 'US',
              status: 'available'
            }
          ],
          gatewayConfigured: true,
          regionMatched: true,
          manualChallengeMode: 'operator_prompt'
        }
      })
    );
    (prisma.systemParameter.findUnique as jest.Mock).mockResolvedValue({
      id: 'gateway-nodes',
      key: 'apple_web_gateway_nodes',
      value: {
        items: [
          {
            id: 'awg_us_1',
            name: 'US Los Angeles',
            countryCode: 'US',
            protocol: 'trojan',
            status: 'available',
            rawEncrypted: 'encrypted:trojan://secret@us.example.com:443#US'
          }
        ]
      },
      group: 'apple_web_gateway',
      remark: 'Apple 官网检查 Worker 节点池',
      updatedByUserId: null,
      createdAt: now,
      updatedAt: now
    });

    const result = await service.webCheckGateways(taskId);

    expect(result.canRunWithSyncedNode).toBe(true);
    expect(result.candidates).toEqual([
      expect.objectContaining({
        id: 'awg_us_1',
        countryCode: 'US',
        protocol: 'trojan',
        hasEncryptedConfig: true
      })
    ]);
    expect(JSON.stringify(result)).not.toContain('trojan://secret');
    expect(JSON.stringify(result)).not.toContain('rawEncrypted');
  });

  it('marks gateway node unavailable and moves task to manual verification on exit country mismatch', async () => {
    const { service, prisma, tx, auditLogsService, fieldEncryptionService } = createService({
      taskType: 'check_status',
      inputPayloadEncrypted: 'encrypted-web-check-input',
      status: 'running'
    });
    (fieldEncryptionService.decrypt as jest.Mock).mockReturnValue(
      JSON.stringify({
        executionPlan: {
          adapterVersion: 'apple-web-v1',
          accountRegion: 'US',
          exitCountry: 'US',
          countryCode: 'US',
          locale: 'en-US',
          timezone: 'America/Los_Angeles',
          appleCountryUrl: 'https://www.apple.com/',
          appleAccountSignInUrl: 'https://account.apple.com/sign-in',
          gatewayProfileCode: 'awg_us_1',
          gatewayNodeId: 'awg_us_1',
          gatewayNodeName: 'US Los Angeles',
          gatewayNodeCandidates: [
            {
              id: 'awg_us_1',
              name: 'US Los Angeles',
              countryCode: 'US',
              status: 'available'
            }
          ],
          gatewayConfigured: true,
          regionMatched: true,
          manualChallengeMode: 'operator_prompt'
        }
      })
    );
    (prisma.systemParameter.findUnique as jest.Mock).mockResolvedValue({
      id: 'gateway-nodes',
      key: 'apple_web_gateway_nodes',
      value: {
        items: [
          {
            id: 'awg_us_1',
            name: 'US Los Angeles',
            countryCode: 'US',
            protocol: 'trojan',
            status: 'available',
            rawEncrypted: 'encrypted-node'
          }
        ]
      },
      group: 'apple_web_gateway',
      remark: 'Apple 官网检查 Worker 节点池',
      updatedByUserId: null,
      createdAt: now,
      updatedAt: now
    });
    (tx.automationTask.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...taskBase,
        ...data,
        appleAccount: accountRelation,
        logs: []
      })
    );

    const result = await service.recordWebCheckGatewayAttempt(
      taskId,
      {
        nodeId: 'awg_us_1',
        status: 'success',
        exitIp: '203.0.113.10',
        exitCountry: 'SG',
        latencyMs: 120
      },
      operator
    );

    expect(result.task.status).toBe('waiting_manual_verify');
    expect(result.gatewayAttempt).toEqual(
      expect.objectContaining({
        nodeId: 'awg_us_1',
        status: 'failed',
        expectedExitCountry: 'US',
        detectedExitCountry: 'SG',
        exitCountryMatched: false,
        exitIpProvided: true
      })
    );
    expect(JSON.stringify(result.gatewayAttempt)).not.toContain('203.0.113.10');
    expect(prisma.systemParameter.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'apple_web_gateway_nodes' },
        data: expect.objectContaining({
          value: expect.objectContaining({
            items: [
              expect.objectContaining({
                id: 'awg_us_1',
                status: 'unavailable',
                latencyMs: 120,
                failureReason: '出口国家不匹配：期望 US，实际 SG'
              })
            ]
          })
        })
      })
    );
    expect(tx.automationTask.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'waiting_manual_verify',
          manualRequired: true,
          errorCode: 'gateway_exit_check_failed'
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'apple_automation_task.web_check_gateway_attempt'
      })
    );
  });

  it('allows batch Apple web status checks to use a stable gateway country different from account region', async () => {
    const previousGatewayRegions = process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS;
    process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS = 'US';
    const { service, prisma, tx } = createService({
      appleAccount: {
        region: 'MY'
      }
    });

    (prisma.appleAccount.findMany as jest.Mock).mockResolvedValue([
      { id: appleAccountId, region: 'MY' }
    ]);
    (tx.automationTask.create as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...taskBase,
        ...data,
        resultPayload: data.resultPayload,
        appleAccount: {
          ...accountRelation,
          region: 'MY'
        }
      })
    );

    try {
      const result = await service.batchStatusCheck(
        {
          appleAccountIds: [appleAccountId],
          gatewayRegion: 'US'
        },
        operator
      );

      expect(result.queuedCount).toBe(1);
      expect(result.manualRequiredCount).toBe(0);
      expect(tx.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'queued',
            manualRequired: false,
            resultPayload: expect.objectContaining({
              executionPlan: expect.objectContaining({
                accountRegion: 'MY',
                exitCountry: 'US',
                regionMatched: false,
                gatewayConfigured: true
              })
            })
          })
        })
      );
    } finally {
      restoreEnvValue('APPLE_WEB_CHECK_GATEWAY_REGIONS', previousGatewayRegions);
    }
  });

  it('moves check balance without saved password to manual verification instead of snapshot success', async () => {
    const manualTask = {
      ...taskBase,
      status: 'waiting_manual_verify',
      manualRequired: true,
      errorCode: 'apple_balance_worker_password_missing',
      errorMessage: 'Apple ID 未保存密码，无法执行真实 Apple 官网余额查询',
      resultPayload: {
        systemBalanceSnapshot: '50',
        currency: 'USD',
        source: 'apple_balance_worker',
        taskType: 'check_balance',
        workerConfigFingerprint: 'default-worker-fingerprint',
        workerStatus: 'blocked_by_missing_password'
      },
      finishedAt: now
    };
    const { service, prisma } = createService();
    (prisma.automationTask.update as jest.Mock)
      .mockResolvedValueOnce({ ...taskBase, status: 'running' })
      .mockResolvedValueOnce(manualTask);

    const result = await service.runManualReview(taskId, operator);

    expect(result.status).toBe('waiting_manual_verify');
    expect(result.manualRequired).toBe(true);
    expect(result.errorCode).toBe('apple_balance_worker_password_missing');
    expect(result.resultPayload).toEqual(
      expect.objectContaining({
        source: 'apple_balance_worker',
        taskType: 'check_balance',
        workerStatus: 'blocked_by_missing_password',
        workerConfigFingerprint: expect.any(String),
        systemBalanceSnapshot: '50',
        currency: 'USD'
      })
    );
    expect(result.resultPayload).not.toEqual(
      expect.objectContaining({
        source: 'system_snapshot',
        workerStatus: 'blocked_by_missing_worker'
      })
    );
    expect(prisma.automationTask.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'waiting_manual_verify',
          manualRequired: true,
          resultPayload: expect.objectContaining({
            source: 'apple_balance_worker',
            workerStatus: 'blocked_by_missing_password',
            workerConfigFingerprint: expect.any(String),
            systemBalanceSnapshot: '50',
            currency: 'USD'
          })
        })
      })
    );
    expect(prisma.automationTaskLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          level: 'warning',
          message: 'Apple 余额 Worker 缺少账号密码，已转人工验证',
          payload: expect.objectContaining({
            source: 'apple_balance_worker',
            workerStatus: 'blocked_by_missing_password',
            workerConfigFingerprint: expect.any(String),
            systemBalanceSnapshot: '50',
            currency: 'USD'
          })
        })
      })
    );
  });

  it('moves check balance to manual verification when Apple balance worker is disabled', async () => {
    const previousDisabled = process.env.APPLE_BALANCE_WORKER_DISABLED;
    process.env.APPLE_BALANCE_WORKER_DISABLED = 'true';
    const manualTask = {
      ...taskBase,
      status: 'waiting_manual_verify',
      manualRequired: true,
      errorCode: 'apple_balance_worker_required',
      errorMessage:
        'Apple ID 余额查询必须配置 Apple 余额 Worker 登录 Apple 官网读取，系统快照不能作为实时余额结果',
      resultPayload: {
        balanceSnapshot: '50',
        systemBalanceSnapshot: '50',
        currency: 'USD',
        source: 'system_snapshot',
        workerStatus: 'blocked_by_missing_worker',
        requiredAction: 'configure_apple_balance_worker_or_manual_official_check'
      },
      finishedAt: now
    };
    const { service, prisma } = createService();
    (prisma.automationTask.update as jest.Mock)
      .mockResolvedValueOnce({ ...taskBase, status: 'running' })
      .mockResolvedValueOnce(manualTask);

    try {
      const result = await service.runManualReview(taskId, operator);

      expect(result.status).toBe('waiting_manual_verify');
      expect(result.manualRequired).toBe(true);
      expect(result.errorCode).toBe('apple_balance_worker_required');
      expect(result.resultPayload).toEqual({
        balanceSnapshot: '50',
        systemBalanceSnapshot: '50',
        currency: 'USD',
        source: 'system_snapshot',
        workerStatus: 'blocked_by_missing_worker',
        requiredAction: 'configure_apple_balance_worker_or_manual_official_check'
      });
      expect(prisma.automationTaskLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            level: 'warning',
            message: 'Apple 余额 Worker 未配置；已保留系统余额快照并转人工确认'
          })
        })
      );
    } finally {
      restoreEnvValue('APPLE_BALANCE_WORKER_DISABLED', previousDisabled);
    }
  });

  it('moves batch balance checks to manual verification when Apple balance worker is not configured', async () => {
    const previousCommand = process.env.APPLE_BALANCE_WORKER_COMMAND;
    const previousArgs = process.env.APPLE_BALANCE_WORKER_ARGS;
    const previousDisabled = process.env.APPLE_BALANCE_WORKER_DISABLED;
    delete process.env.APPLE_BALANCE_WORKER_COMMAND;
    delete process.env.APPLE_BALANCE_WORKER_ARGS;
    process.env.APPLE_BALANCE_WORKER_DISABLED = 'true';
    const { service, tx, auditLogsService } = createService();
    (tx.automationTask.create as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...taskBase,
        ...data,
        resultPayload: data.resultPayload,
        appleAccount: accountRelation
      })
    );

    try {
      await service.createBalanceCheckBatch(
        {
          appleAccountIds: [appleAccountId],
          priority: 'high',
          note: '官网余额核对'
        },
        operator
      );

      expect(tx.automationTaskBatch.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'waiting_manual_verify',
            queuedCount: 0,
            successCount: 0,
            manualRequiredCount: 1,
            finishedAt: null
          })
        })
      );
      expect(tx.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskType: 'check_balance',
            status: 'waiting_manual_verify',
            manualRequired: true,
            errorCode: 'apple_balance_worker_required',
            resultPayload: expect.objectContaining({
              source: 'system_snapshot',
              workerStatus: 'blocked_by_missing_worker',
              systemBalanceSnapshot: '50'
            })
          })
        })
      );
      expect(tx.automationTaskLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            level: 'warning',
            message: 'Apple 余额 Worker 未配置；已保留系统余额快照并转人工确认',
            payload: expect.objectContaining({
              source: 'system_snapshot',
              workerStatus: 'blocked_by_missing_worker'
            })
          })
        })
      );
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'apple_automation_task.batch_balance_check',
          afterData: expect.objectContaining({
            source: 'system_snapshot',
            queuedCount: 0,
            manualRequiredCount: 1
          })
        })
      );
    } finally {
      restoreEnvValue('APPLE_BALANCE_WORKER_COMMAND', previousCommand);
      restoreEnvValue('APPLE_BALANCE_WORKER_ARGS', previousArgs);
      restoreEnvValue('APPLE_BALANCE_WORKER_DISABLED', previousDisabled);
    }
  });

  it('queues batch balance checks for the configured Apple balance worker instead of writing snapshot success', async () => {
    const previousCommand = process.env.APPLE_BALANCE_WORKER_COMMAND;
    const previousArgs = process.env.APPLE_BALANCE_WORKER_ARGS;
    process.env.APPLE_BALANCE_WORKER_COMMAND = 'node';
    process.env.APPLE_BALANCE_WORKER_ARGS = '[]';
    const { service, tx, auditLogsService } = createService();
    (tx.automationTask.create as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...taskBase,
        ...data,
        resultPayload: data.resultPayload,
        appleAccount: accountRelation
      })
    );

    try {
      await service.createBalanceCheckBatch(
        {
          appleAccountIds: [appleAccountId],
          priority: 'high',
          note: '官网余额核对'
        },
        operator
      );

      expect(tx.automationTaskBatch.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'queued',
            queuedCount: 1,
            successCount: 0,
            finishedAt: null
          })
        })
      );
      expect(tx.automationTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskType: 'check_balance',
            status: 'queued',
            startedAt: null,
            finishedAt: null,
            resultPayload: expect.objectContaining({
              source: 'apple_balance_worker',
              workerStatus: 'queued',
              systemBalanceSnapshot: '50'
            })
          })
        })
      );
      expect(tx.automationTaskLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            level: 'info',
            message: '批量余额查询已进入 Apple 余额 Worker 队列',
            payload: expect.objectContaining({
              source: 'apple_balance_worker'
            })
          })
        })
      );
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'apple_automation_task.batch_balance_check',
          afterData: expect.objectContaining({
            source: 'apple_balance_worker',
            queuedCount: 1
          })
        })
      );
    } finally {
      restoreEnvValue('APPLE_BALANCE_WORKER_COMMAND', previousCommand);
      restoreEnvValue('APPLE_BALANCE_WORKER_ARGS', previousArgs);
    }
  });

  it('runs configured Apple balance worker and redacts sensitive output before writing results', async () => {
    const previousCommand = process.env.APPLE_BALANCE_WORKER_COMMAND;
    const previousArgs = process.env.APPLE_BALANCE_WORKER_ARGS;
    const previousTimeout = process.env.APPLE_BALANCE_WORKER_TIMEOUT_MS;
    process.env.APPLE_BALANCE_WORKER_COMMAND = 'node';
    process.env.APPLE_BALANCE_WORKER_ARGS = '["scripts/apple-balance-worker.mjs"]';
    process.env.APPLE_BALANCE_WORKER_TIMEOUT_MS = '120000';

    const { service, prisma, fieldEncryptionService } = createService({
      taskType: 'check_balance',
      inputPayloadEncrypted: 'encrypted-balance-input'
    });
    (fieldEncryptionService.decrypt as jest.Mock).mockImplementation((value: string) => {
      if (value === 'encrypted-apple-password') return 'secret-password';
      if (value === 'encrypted-balance-input') {
        return JSON.stringify({ verificationCode: '654321' });
      }
      return null;
    });
    const balanceWorker = service as unknown as {
      runAppleBalanceWorkerCommand: (...args: unknown[]) => Promise<unknown>;
    };
    const runSpy = jest.spyOn(balanceWorker, 'runAppleBalanceWorkerCommand').mockResolvedValue({
      status: 'success',
      message: 'balance ok apple.user@example.com secret-password 654321',
      errorCode: null,
      balance: '38.5',
      currency: 'USD',
      resultPayload: {
        balance: '38.50',
        currency: 'USD',
        applePageEvidence: {
          pageUrl: 'https://account.apple.com/billing?session=secret-token',
          pageTitle: 'Apple Account Balance',
          checkedAt: now.toISOString(),
          pageSummary: 'apple.user@example.com secret-password 654321 balance page'
        }
      }
    });

    (prisma.automationTask.update as jest.Mock)
      .mockResolvedValueOnce({ ...taskBase, taskType: 'check_balance', status: 'running' })
      .mockResolvedValueOnce({
        ...taskBase,
        taskType: 'check_balance',
        status: 'success',
        manualRequired: false
      });

    try {
      await service.runManualReview(taskId, operator);

      expect(runSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'node',
          args: ['scripts/apple-balance-worker.mjs'],
          timeoutMs: 120000
        }),
        expect.objectContaining({
          taskType: 'check_balance',
          appleAccount: expect.objectContaining({
            appleId: 'apple.user@example.com',
            password: 'secret-password',
            currentBalance: '50'
          }),
          inputPayload: {
            verificationCode: '654321'
          },
          workerConfigFingerprint: expect.stringMatching(/^sha256:[0-9a-f]{64}$/)
        })
      );
      const writeCall = (prisma.automationTask.update as jest.Mock).mock.calls.at(-1)?.[0];
      expect(writeCall.data).toEqual(
        expect.objectContaining({
          status: 'success',
          manualRequired: false,
          errorCode: null,
          errorMessage: null,
          resultPayload: expect.objectContaining({
            source: 'apple_balance_worker',
            workerConfigFingerprint: expect.stringMatching(/^sha256:[0-9a-f]{64}$/),
            workerStatus: 'success',
            balanceSnapshot: '38.5',
            realTimeBalance: '38.5',
            systemBalanceSnapshot: '50',
            currency: 'USD',
            applePageEvidence: expect.objectContaining({
              pageUrl: 'https://account.apple.com/billing',
              checkedAt: now.toISOString()
            })
          })
        })
      );
      const writtenPayload = JSON.stringify(writeCall.data.resultPayload);
      expect(writtenPayload).toContain('[已脱敏]');
      expect(writtenPayload).toContain('https://account.apple.com/billing');
      expect(writtenPayload).not.toContain('secret-token');
      expect(writtenPayload).not.toContain('apple.user@example.com');
      expect(writtenPayload).not.toContain('secret-password');
      expect(writtenPayload).not.toContain('654321');
    } finally {
      runSpy.mockRestore();
      restoreEnvValue('APPLE_BALANCE_WORKER_COMMAND', previousCommand);
      restoreEnvValue('APPLE_BALANCE_WORKER_ARGS', previousArgs);
      restoreEnvValue('APPLE_BALANCE_WORKER_TIMEOUT_MS', previousTimeout);
    }
  });

  it('does not complete Apple ID status checks from a system status snapshot', async () => {
    const manualTask = {
      ...taskBase,
      taskType: 'check_status',
      status: 'waiting_manual_verify',
      manualRequired: true,
      errorCode: 'apple_web_worker_required',
      errorMessage: 'Apple ID 状态检测必须登录 Apple 官网判定，不能使用系统当前状态快照',
      resultPayload: {
        source: 'apple_web_worker_required',
        requiredAction: 'login_apple_official_site'
      },
      finishedAt: now
    };
    const { service, prisma, tx } = createService({ taskType: 'check_status' });
    (prisma.automationTask.update as jest.Mock)
      .mockResolvedValueOnce({ ...taskBase, taskType: 'check_status', status: 'running' })
      .mockResolvedValueOnce(manualTask);

    const result = await service.runManualReview(taskId, operator);

    expect(result.status).toBe('waiting_manual_verify');
    expect(result.manualRequired).toBe(true);
    expect(result.errorCode).toBe('apple_web_worker_required');
    expect(prisma.appleAccountStatusCheck.create).not.toHaveBeenCalled();
    expect(tx.appleAccountStatusCheck.create).not.toHaveBeenCalled();
    expect(prisma.appleAccount.update).not.toHaveBeenCalled();
    expect(prisma.automationTaskLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          level: 'warning',
          message: '状态检测需要真实 Apple 官网 Worker 或人工登录 Apple 官网确认'
        })
      })
    );
  });

  it('runs configured Apple action worker and redacts sensitive output before writing results', async () => {
    const previousCommand = process.env.APPLE_ACTION_WORKER_COMMAND;
    const previousArgs = process.env.APPLE_ACTION_WORKER_ARGS;
    const previousTimeout = process.env.APPLE_ACTION_WORKER_TIMEOUT_MS;
    process.env.APPLE_ACTION_WORKER_COMMAND = 'node';
    process.env.APPLE_ACTION_WORKER_ARGS = '["scripts/apple-action-worker.mjs"]';
    process.env.APPLE_ACTION_WORKER_TIMEOUT_MS = '120000';

    const { service, prisma, fieldEncryptionService } = createService({
      taskType: 'topup',
      inputPayloadEncrypted: 'encrypted-topup-input'
    });
    (prisma.appleAccount.findFirst as jest.Mock).mockResolvedValue({
      id: appleAccountId,
      appleId: 'apple.user@example.com',
      passwordEncrypted: 'encrypted-apple-password',
      region: 'US',
      currentBalance: new Prisma.Decimal('50'),
      currency: 'USD',
      status: 'normal'
    });
    (fieldEncryptionService.decrypt as jest.Mock).mockImplementation((value: string) => {
      if (value === 'encrypted-apple-password') return 'secret-password';
      if (value === 'encrypted-topup-input') {
        return JSON.stringify({ amount: '10', verificationCode: '654321' });
      }
      return null;
    });
    const actionWorker = service as unknown as {
      runAppleActionWorkerCommand: (...args: unknown[]) => Promise<unknown>;
    };
    const runSpy = jest.spyOn(actionWorker, 'runAppleActionWorkerCommand').mockResolvedValue({
      status: 'success',
      message: 'topup ok apple.user@example.com secret-password 654321',
      errorCode: null,
      resultPayload: {
        receipt: 'apple.user@example.com secret-password 654321',
        applePageEvidence: {
          actionType: 'topup',
          pageUrl: 'https://account.apple.com/billing/topup?session=secret-token',
          pageTitle: 'Apple Account Balance',
          completedAt: now.toISOString(),
          evidenceSummary: 'Top up completed on Apple account page',
          resultState: 'completed'
        }
      }
    });

    (prisma.automationTask.update as jest.Mock)
      .mockResolvedValueOnce({ ...taskBase, taskType: 'topup', status: 'running' })
      .mockResolvedValueOnce({
        ...taskBase,
        taskType: 'topup',
        status: 'success',
        manualRequired: false
      });

    try {
      await service.runManualReview(taskId, operator);

      expect(runSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          command: 'node',
          args: ['scripts/apple-action-worker.mjs'],
          timeoutMs: 120000
        }),
        expect.objectContaining({
          taskType: 'topup',
          appleAccount: expect.objectContaining({
            appleId: 'apple.user@example.com',
            password: 'secret-password'
          }),
          inputPayload: {
            amount: '10',
            verificationCode: '654321'
          },
          workerConfigFingerprint: expect.stringMatching(/^sha256:[0-9a-f]{64}$/)
        })
      );
      const writeCall = (prisma.automationTask.update as jest.Mock).mock.calls.at(-1)?.[0];
      expect(writeCall.data).toEqual(
        expect.objectContaining({
          status: 'success',
          manualRequired: false,
          errorCode: null,
          errorMessage: null,
          resultPayload: expect.objectContaining({
            source: 'apple_action_worker',
            workerConfigFingerprint: expect.stringMatching(/^sha256:[0-9a-f]{64}$/)
          })
        })
      );
      const writtenPayload = JSON.stringify(writeCall.data.resultPayload);
      expect(writtenPayload).toContain('apple_action_worker');
      expect(writtenPayload).toContain('https://account.apple.com/billing/topup');
      expect(writtenPayload).not.toContain('secret-token');
      expect(writtenPayload).toContain('[已脱敏]');
      expect(writtenPayload).not.toContain('apple.user@example.com');
      expect(writtenPayload).not.toContain('secret-password');
      expect(writtenPayload).not.toContain('654321');
    } finally {
      runSpy.mockRestore();
      restoreEnvValue('APPLE_ACTION_WORKER_COMMAND', previousCommand);
      restoreEnvValue('APPLE_ACTION_WORKER_ARGS', previousArgs);
      restoreEnvValue('APPLE_ACTION_WORKER_TIMEOUT_MS', previousTimeout);
    }
  });

  it('does not mark Apple balance worker success without official page evidence as success', async () => {
    const previousCommand = process.env.APPLE_BALANCE_WORKER_COMMAND;
    const previousArgs = process.env.APPLE_BALANCE_WORKER_ARGS;
    process.env.APPLE_BALANCE_WORKER_COMMAND = 'node';
    process.env.APPLE_BALANCE_WORKER_ARGS = '[]';

    const { service, prisma, fieldEncryptionService } = createService({
      taskType: 'check_balance',
      inputPayloadEncrypted: 'encrypted-balance-input'
    });
    (fieldEncryptionService.decrypt as jest.Mock).mockImplementation((value: string) => {
      if (value === 'encrypted-apple-password') return 'secret-password';
      if (value === 'encrypted-balance-input')
        return JSON.stringify({ verificationCode: '654321' });
      return null;
    });
    const balanceWorker = service as unknown as {
      runAppleBalanceWorkerCommand: (...args: unknown[]) => Promise<unknown>;
    };
    const runSpy = jest.spyOn(balanceWorker, 'runAppleBalanceWorkerCommand').mockResolvedValue({
      status: 'success',
      message: 'balance ok',
      errorCode: null,
      balance: '38.5',
      currency: 'USD',
      resultPayload: {
        balance: '38.50',
        currency: 'USD'
      }
    });

    (prisma.automationTask.update as jest.Mock)
      .mockResolvedValueOnce({ ...taskBase, taskType: 'check_balance', status: 'running' })
      .mockResolvedValueOnce({
        ...taskBase,
        taskType: 'check_balance',
        status: 'failed',
        manualRequired: false,
        errorCode: 'apple_balance_worker_evidence_missing'
      });

    try {
      await service.runManualReview(taskId, operator);

      const writeCall = (prisma.automationTask.update as jest.Mock).mock.calls.at(-1)?.[0];
      expect(writeCall.data).toEqual(
        expect.objectContaining({
          status: 'failed',
          manualRequired: false,
          errorCode: 'apple_balance_worker_evidence_missing',
          errorMessage: 'Apple 余额 Worker 返回成功但缺少 Apple 官方页面余额证据 applePageEvidence'
        })
      );
    } finally {
      runSpy.mockRestore();
      restoreEnvValue('APPLE_BALANCE_WORKER_COMMAND', previousCommand);
      restoreEnvValue('APPLE_BALANCE_WORKER_ARGS', previousArgs);
    }
  });

  it('does not mark Apple action worker success without official page evidence as success', async () => {
    const previousCommand = process.env.APPLE_ACTION_WORKER_COMMAND;
    process.env.APPLE_ACTION_WORKER_COMMAND = 'node';

    const { service, prisma, fieldEncryptionService } = createService({
      taskType: 'topup',
      inputPayloadEncrypted: 'encrypted-topup-input'
    });
    (prisma.appleAccount.findFirst as jest.Mock).mockResolvedValue({
      id: appleAccountId,
      appleId: 'apple.user@example.com',
      passwordEncrypted: 'encrypted-apple-password',
      region: 'US',
      currentBalance: new Prisma.Decimal('50'),
      currency: 'USD',
      status: 'normal'
    });
    (fieldEncryptionService.decrypt as jest.Mock).mockImplementation((value: string) => {
      if (value === 'encrypted-apple-password') return 'secret-password';
      if (value === 'encrypted-topup-input') return JSON.stringify({ amount: '10' });
      return null;
    });
    const actionWorker = service as unknown as {
      runAppleActionWorkerCommand: (...args: unknown[]) => Promise<unknown>;
    };
    const runSpy = jest.spyOn(actionWorker, 'runAppleActionWorkerCommand').mockResolvedValue({
      status: 'success',
      message: 'topup ok',
      errorCode: null,
      resultPayload: {
        receipt: 'R-10001'
      }
    });

    (prisma.automationTask.update as jest.Mock)
      .mockResolvedValueOnce({ ...taskBase, taskType: 'topup', status: 'running' })
      .mockResolvedValueOnce({
        ...taskBase,
        taskType: 'topup',
        status: 'failed',
        manualRequired: false,
        errorCode: 'apple_action_worker_evidence_missing'
      });

    try {
      await service.runManualReview(taskId, operator);

      const writeCall = (prisma.automationTask.update as jest.Mock).mock.calls.at(-1)?.[0];
      expect(writeCall.data).toEqual(
        expect.objectContaining({
          status: 'failed',
          manualRequired: false,
          errorCode: 'apple_action_worker_evidence_missing',
          errorMessage: 'Apple 动作 Worker 返回成功但缺少 Apple 官方页面动作证据 applePageEvidence'
        })
      );
    } finally {
      runSpy.mockRestore();
      restoreEnvValue('APPLE_ACTION_WORKER_COMMAND', previousCommand);
    }
  });

  it('keeps high-risk Apple actions manual when the action worker command is not configured', async () => {
    const previousCommand = process.env.APPLE_ACTION_WORKER_COMMAND;
    const previousDisabled = process.env.APPLE_ACTION_WORKER_DISABLED;
    delete process.env.APPLE_ACTION_WORKER_COMMAND;
    process.env.APPLE_ACTION_WORKER_DISABLED = 'true';
    const { service, prisma } = createService({ taskType: 'topup' });
    (prisma.appleAccount.findFirst as jest.Mock).mockResolvedValue({
      id: appleAccountId,
      appleId: 'apple.user@example.com',
      passwordEncrypted: 'encrypted-apple-password',
      region: 'US',
      currentBalance: new Prisma.Decimal('50'),
      currency: 'USD',
      status: 'normal'
    });
    (prisma.automationTask.update as jest.Mock)
      .mockResolvedValueOnce({ ...taskBase, taskType: 'topup', status: 'running' })
      .mockResolvedValueOnce({
        ...taskBase,
        taskType: 'topup',
        status: 'waiting_manual_verify',
        manualRequired: true
      });

    try {
      await service.runManualReview(taskId, operator);
      const writeCall = (prisma.automationTask.update as jest.Mock).mock.calls.at(-1)?.[0];
      expect(writeCall.data).toEqual(
        expect.objectContaining({
          status: 'waiting_manual_verify',
          manualRequired: true,
          errorCode: 'apple_action_worker_required'
        })
      );
    } finally {
      restoreEnvValue('APPLE_ACTION_WORKER_COMMAND', previousCommand);
      restoreEnvValue('APPLE_ACTION_WORKER_DISABLED', previousDisabled);
    }
  });

  it('does not fallback unfinished status batch results to the account current status', async () => {
    const { service, prisma } = createService({
      taskType: 'check_status',
      batchId,
      status: 'queued',
      resultPayload: null
    });
    (prisma.automationTaskBatch.findUnique as jest.Mock).mockResolvedValue({
      id: batchId,
      batchType: 'status_check',
      status: 'queued',
      totalCount: 1,
      queuedCount: 1,
      runningCount: 0,
      successCount: 0,
      failedCount: 0,
      manualRequiredCount: 0,
      note: null,
      createdByUserId: userId,
      startedAt: now,
      finishedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: null
    });
    (prisma.automationTask.findMany as jest.Mock).mockResolvedValueOnce([
      {
        ...taskBase,
        taskType: 'check_status',
        batchId,
        status: 'queued',
        resultPayload: null
      }
    ]);

    const result = await service.getBatchResults(batchId);

    expect(result.items[0]).toEqual(
      expect.objectContaining({
        resultStatus: null,
        suggestedAction: '等待 Apple 官网 Worker 登录检测'
      })
    );
  });

  it('writes Apple web verification-required results back to account status checks', async () => {
    const { service, tx } = createService({
      taskType: 'check_status',
      status: 'running'
    });

    await service.writeResult(
      taskId,
      {
        status: 'need_review',
        resultPayload: {
          resultStatus: 'need_verify',
          source: 'apple_web_worker',
          message: 'Apple 官网要求验证码',
          checkedAt: now.toISOString(),
          applePageEvidence: {
            pageUrl: 'https://account.apple.com/account/manage?session=secret-token',
            pageTitle: 'Apple Account',
            pageSummary: 'Apple 官网要求验证码'
          }
        },
        errorCode: 'apple_verification_required',
        errorMessage: 'Apple 官网要求验证码'
      },
      operator
    );

    expect(tx.automationTask.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'need_review',
          manualRequired: true,
          errorCode: 'apple_verification_required',
          errorMessage: 'Apple 官网要求验证码'
        })
      })
    );
    expect(tx.appleAccountStatusCheck.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          appleAccountId,
          checkType: 'automation',
          resultStatus: 'need_verify',
          remark: expect.stringContaining('Apple 官网 Worker 回写')
        })
      })
    );
    expect(tx.appleAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: appleAccountId },
        data: expect.objectContaining({
          status: 'need_verify',
          updatedByUserId: userId
        })
      })
    );
  });

  it('does not write failed Apple web status results back to account status checks', async () => {
    const { service, tx } = createService({
      taskType: 'check_status',
      status: 'running'
    });

    await service.writeResult(
      taskId,
      {
        status: 'failed',
        resultPayload: {
          resultStatus: 'normal',
          source: 'apple_web_worker',
          message: 'Apple 官网检测执行器失败，不能把夹带状态写成正常',
          checkedAt: now.toISOString(),
          applePageEvidence: {
            pageUrl: 'https://account.apple.com/account/manage?session=secret-token',
            pageTitle: 'Apple Account',
            pageSummary: 'Apple 官网页面曾打开，但执行器失败'
          }
        },
        errorCode: 'apple_web_worker_failed',
        errorMessage: 'Apple 官网检测执行器失败'
      },
      operator
    );

    expect(tx.automationTask.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'failed',
          manualRequired: true,
          errorCode: 'apple_web_worker_failed',
          errorMessage: 'Apple 官网检测执行器失败'
        })
      })
    );
    expect(tx.appleAccountStatusCheck.create).not.toHaveBeenCalled();
    expect(tx.appleAccount.update).not.toHaveBeenCalled();
  });

  it('rejects result writeback without an explicit status instead of defaulting to success', async () => {
    const { service, tx } = createService({
      taskType: 'check_status',
      status: 'running'
    });

    await expect(
      service.writeResult(
        taskId,
        {
          resultPayload: {
            resultStatus: 'normal',
            source: 'manual_apple_official_site'
          }
        } as never,
        operator
      )
    ).rejects.toThrow('automation task result status is required');
    expect(tx.automationTask.update).not.toHaveBeenCalled();
  });

  it('rejects manually writing check_status success without official page evidence', async () => {
    const { service } = createService({
      taskType: 'check_status',
      status: 'running'
    });

    await expect(
      service.writeResult(
        taskId,
        {
          status: 'success',
          resultPayload: {
            resultStatus: 'normal',
            source: 'manual_apple_official_site',
            message: 'Apple ID 正常'
          }
        },
        operator
      )
    ).rejects.toThrow('check_status result requires applePageEvidence from an Apple official page');
  });

  it('rejects manually writing check_status success with non-HTTPS Apple page evidence', async () => {
    const { service } = createService({
      taskType: 'check_status',
      status: 'running'
    });

    await expect(
      service.writeResult(
        taskId,
        {
          status: 'success',
          resultPayload: {
            resultStatus: 'normal',
            source: 'manual_apple_official_site',
            applePageEvidence: {
              pageUrl: 'http://account.apple.com/account/manage',
              checkedAt: now.toISOString(),
              pageSummary: 'not secure Apple page'
            }
          }
        },
        operator
      )
    ).rejects.toThrow('check_status result requires applePageEvidence from an Apple official page');
  });

  it('rejects manually writing check_status normal success with Apple sign-in page evidence', async () => {
    const { service } = createService({
      taskType: 'check_status',
      status: 'running'
    });

    await expect(
      service.writeResult(
        taskId,
        {
          status: 'success',
          resultPayload: {
            resultStatus: 'normal',
            source: 'manual_apple_official_site',
            applePageEvidence: {
              pageUrl: 'https://account.apple.com/sign-in?state=secret-token',
              checkedAt: now.toISOString(),
              pageSummary: 'still on Apple sign-in page'
            }
          }
        },
        operator
      )
    ).rejects.toThrow('check_status result requires applePageEvidence from an Apple official page');
  });

  it('rejects manually writing high-risk Apple action success without official page evidence', async () => {
    const { service } = createService({
      taskType: 'topup',
      status: 'running'
    });

    await expect(
      service.writeResult(
        taskId,
        {
          status: 'success',
          resultPayload: {
            resultStatus: 'success'
          }
        },
        operator
      )
    ).rejects.toThrow(
      'Apple action success requires applePageEvidence from an Apple official page'
    );
  });

  it('rejects manually writing high-risk Apple action success with Apple sign-in page evidence', async () => {
    const { service } = createService({
      taskType: 'topup',
      status: 'running'
    });

    await expect(
      service.writeResult(
        taskId,
        {
          status: 'success',
          resultPayload: {
            source: 'manual_apple_official_site',
            applePageEvidence: {
              actionType: 'topup',
              pageUrl: 'https://account.apple.com/sign-in',
              completedAt: now.toISOString(),
              evidenceSummary: 'still on Apple sign-in page'
            }
          }
        },
        operator
      )
    ).rejects.toThrow(
      'Apple action success requires applePageEvidence from an Apple official page'
    );
  });

  it('rejects manually writing check_balance success without a valid balance', async () => {
    const { service } = createService({
      taskType: 'check_balance',
      status: 'running'
    });

    await expect(
      service.writeResult(
        taskId,
        {
          status: 'success',
          resultPayload: {
            source: 'manual_apple_official_site',
            applePageEvidence: {
              pageUrl: 'https://account.apple.com/billing',
              pageTitle: 'Apple Account Balance',
              pageSummary: 'Apple balance page',
              checkedAt: now.toISOString()
            }
          }
        },
        operator
      )
    ).rejects.toThrow(
      'check_balance success requires resultPayload.balance as a non-negative decimal'
    );
  });

  it('rejects manually writing check_balance success without official page evidence', async () => {
    const { service } = createService({
      taskType: 'check_balance',
      status: 'running'
    });

    await expect(
      service.writeResult(
        taskId,
        {
          status: 'success',
          resultPayload: {
            balance: '38.5',
            source: 'manual_apple_official_site'
          }
        },
        operator
      )
    ).rejects.toThrow(
      'check_balance success requires applePageEvidence from an Apple official page'
    );
  });

  it('rejects manually writing check_balance success with Apple sign-in page evidence', async () => {
    const { service } = createService({
      taskType: 'check_balance',
      status: 'running'
    });

    await expect(
      service.writeResult(
        taskId,
        {
          status: 'success',
          resultPayload: {
            balance: '38.5',
            source: 'manual_apple_official_site',
            applePageEvidence: {
              pageUrl: 'https://account.apple.com/sign-in',
              pageTitle: 'Apple Sign In',
              pageSummary: 'still on Apple sign-in page',
              checkedAt: now.toISOString()
            }
          }
        },
        operator
      )
    ).rejects.toThrow(
      'check_balance success requires applePageEvidence from an Apple official page'
    );
  });

  it('allows manually writing check_balance success only with official page evidence', async () => {
    const { service, tx } = createService({
      taskType: 'check_balance',
      status: 'running'
    });

    await service.writeResult(
      taskId,
      {
        status: 'success',
        resultPayload: {
          balance: '38.5000',
          currency: 'USD',
          source: 'manual_apple_official_site',
          checkedAt: now.toISOString(),
          applePageEvidence: {
            pageUrl: 'https://account.apple.com/billing?session=secret-token',
            pageTitle: 'Apple Account Balance',
            pageSummary: 'Apple balance page'
          }
        }
      },
      operator
    );

    expect(tx.automationTask.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'success',
          manualRequired: false,
          resultPayload: expect.objectContaining({
            source: 'manual_apple_official_site',
            balance: '38.5',
            balanceSnapshot: '38.5',
            realTimeBalance: '38.5',
            currency: 'USD',
            applePageEvidence: expect.objectContaining({
              pageUrl: 'https://account.apple.com/billing',
              checkedAt: now.toISOString(),
              pageSummary: 'Apple balance page'
            })
          })
        })
      })
    );
  });

  it('moves manual-review tasks to manual verification when direct execution is unavailable', async () => {
    const previousDisabled = process.env.APPLE_ACTION_WORKER_DISABLED;
    process.env.APPLE_ACTION_WORKER_DISABLED = 'true';
    const manualTask = {
      ...taskBase,
      taskType: 'topup',
      status: 'waiting_manual_verify',
      manualRequired: true,
      errorCode: 'apple_action_worker_required',
      errorMessage: 'Apple 高风险动作必须配置 Apple 动作 Worker 执行，未配置时只能人工处理',
      resultPayload: {
        source: 'apple_action_worker_required',
        taskType: 'topup',
        workerStatus: 'blocked_by_missing_worker',
        requiredAction: 'configure_apple_action_worker_or_manual_official_action'
      },
      finishedAt: now
    };
    const { service, prisma } = createService({ taskType: 'topup' });
    (prisma.automationTask.update as jest.Mock)
      .mockResolvedValueOnce({ ...taskBase, taskType: 'topup', status: 'running' })
      .mockResolvedValueOnce(manualTask);

    try {
      const result = await service.runManualReview(taskId, operator);

      expect(result.status).toBe('waiting_manual_verify');
      expect(result.manualRequired).toBe(true);
      expect(result.errorCode).toBe('apple_action_worker_required');
      expect(prisma.automationTaskLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            level: 'warning',
            message: 'Apple 动作 Worker 未配置；高风险动作已转人工验证'
          })
        })
      );
    } finally {
      restoreEnvValue('APPLE_ACTION_WORKER_DISABLED', previousDisabled);
    }
  });

  it('requeues manual verification task on retry', async () => {
    const { service, prisma } = createService({
      status: 'waiting_manual_verify',
      manualRequired: true,
      errorCode: 'worker_not_configured'
    });
    (prisma.automationTask.update as jest.Mock).mockResolvedValueOnce({
      ...taskBase,
      status: 'queued',
      manualRequired: false,
      errorCode: null,
      retryCount: 1
    });

    const result = await service.retry(taskId, operator);

    expect(result.status).toBe('queued');
    expect(prisma.automationTask.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'queued',
          retryCount: { increment: 1 },
          manualRequired: false,
          errorCode: null,
          errorMessage: null
        })
      })
    );
  });

  it('submits one-time encrypted manual input with TTL and requeues without logging the code', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService({
      status: 'waiting_manual_verify',
      manualRequired: true,
      inputPayloadEncrypted: 'encrypted-existing-input',
      errorCode: 'manual_required',
      errorMessage: 'Apple 要求人工验证码'
    });
    (fieldEncryptionService.decrypt as jest.Mock).mockReturnValue(
      JSON.stringify({
        executionPlan: {
          countryCode: 'US'
        }
      })
    );
    (prisma.automationTask.update as jest.Mock).mockResolvedValueOnce({
      ...taskBase,
      status: 'queued',
      manualRequired: false,
      inputPayloadEncrypted: 'encrypted-input-payload',
      retryCount: 1,
      errorCode: null,
      errorMessage: null
    });

    const result = await service.submitManualInput(
      taskId,
      {
        inputType: 'verification_code',
        value: '123456',
        note: 'Apple 要求验证码'
      },
      operator
    );

    expect(result.status).toBe('queued');
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith(expect.stringContaining('123456'));
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith(
      expect.stringContaining('expiresAt')
    );
    expect(prisma.automationTask.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'queued',
          retryCount: { increment: 1 },
          inputPayloadEncrypted: 'encrypted-input-payload',
          manualRequired: false,
          errorCode: null,
          errorMessage: null
        })
      })
    );
    expect(JSON.stringify((prisma.automationTaskLog.create as jest.Mock).mock.calls)).not.toContain(
      '123456'
    );
    expect(JSON.stringify((auditLogsService.create as jest.Mock).mock.calls)).not.toContain(
      '123456'
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'apple_automation_task.manual_input.submit',
        afterData: expect.objectContaining({
          inputType: 'verification_code',
          valueLength: 6,
          expiresAt: expect.any(String)
        })
      })
    );
  });

  it('clears one-time manual input after worker consumption without keeping the code', async () => {
    const { service, prisma, fieldEncryptionService } = createService({
      status: 'running',
      inputPayloadEncrypted: 'encrypted-existing-input'
    });
    (fieldEncryptionService.decrypt as jest.Mock).mockReturnValue(
      JSON.stringify({
        executionPlan: {
          countryCode: 'US'
        },
        manualInput: {
          inputType: 'verification_code',
          value: '123456',
          note: 'Apple 要求验证码',
          submittedAt: '2026-06-18T00:00:00.000Z',
          expiresAt: '2026-06-18T00:05:00.000Z',
          submittedByUserId: userId
        }
      })
    );

    const result = await service.clearManualInput(taskId, {
      consumedBy: 'apple_web_worker',
      reason: 'unit-test'
    });

    expect(result).toEqual({ cleared: true });
    const encryptedPayload = (fieldEncryptionService.encrypt as jest.Mock).mock.calls.at(-1)?.[0];
    expect(encryptedPayload).toContain('"valueCleared":true');
    expect(encryptedPayload).toContain('"valueLength":6');
    expect(encryptedPayload).not.toContain('123456');
    expect(prisma.automationTask.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          inputPayloadEncrypted: 'encrypted-input-payload'
        })
      })
    );
    expect(JSON.stringify((prisma.automationTaskLog.create as jest.Mock).mock.calls)).not.toContain(
      '123456'
    );
  });

  it('rejects retry while task is already running', async () => {
    const { service } = createService({ status: 'running' });

    await expect(service.retry(taskId, operator)).rejects.toThrow(ConflictException);
  });

  it('bulk deletes selected automation task records and writes an audit log', async () => {
    const { service, prisma, tx, auditLogsService } = createService({
      batchId,
      status: 'success'
    });
    const secondTask = {
      ...taskBase,
      id: secondTaskId,
      batchId,
      status: 'failed',
      createdAt: new Date('2026-06-18T00:01:00.000Z')
    };
    (prisma.automationTask.findMany as jest.Mock)
      .mockResolvedValueOnce([
        {
          id: taskId,
          batchId,
          taskType: 'check_balance',
          status: 'success',
          appleAccountId,
          createdAt: now
        },
        {
          id: secondTaskId,
          batchId,
          taskType: 'check_status',
          status: 'failed',
          appleAccountId,
          createdAt: secondTask.createdAt
        }
      ])
      .mockResolvedValueOnce([]);

    const result = await service.bulkDelete({ ids: [taskId, secondTaskId] }, operator);

    expect(result).toEqual({ deleted: true, count: 2, ids: [taskId, secondTaskId] });
    expect(tx.appleOfficialPriceSnapshot.updateMany).toHaveBeenCalledWith({
      where: { automationTaskId: { in: [taskId, secondTaskId] } },
      data: { automationTaskId: null }
    });
    expect(tx.applePriceChangeReview.updateMany).toHaveBeenCalledWith({
      where: { automationTaskId: { in: [taskId, secondTaskId] } },
      data: { automationTaskId: null }
    });
    expect(tx.automationTask.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [taskId, secondTaskId] } }
    });
    expect(prisma.automationTaskBatch.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: batchId },
        data: expect.objectContaining({ totalCount: 0 })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'apple_automation_task.bulk_delete',
        objectId: taskId
      })
    );
  });
});
