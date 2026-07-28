import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { DataCenterService } from './data-center.service';

type CommandRunner = {
  runCommand: (
    command: string,
    args: string[],
    env: NodeJS.ProcessEnv
  ) => Promise<{ stdout: string; stderr: string }>;
};

describe('DataCenterService', () => {
  const now = new Date('2026-06-18T00:00:00.000Z');
  const user = {
    id: '33333333-3333-4333-8333-333333333333',
    username: 'admin',
    displayName: '管理员',
    roles: ['admin'],
    permissions: []
  };
  const backupJob = {
    id: '11111111-1111-4111-8111-111111111111',
    jobType: 'database',
    status: 'pending',
    storagePath: null,
    fileSize: null,
    startedAt: null,
    finishedAt: null,
    errorMessage: null,
    remark: 'unit test backup',
    createdById: user.id,
    createdAt: now,
    createdBy: {
      id: user.id,
      username: user.username,
      displayName: user.displayName
    }
  };
  const restoreJob = {
    id: '22222222-2222-4222-8222-222222222222',
    backupJobId: backupJob.id,
    restoreScope: 'database',
    status: 'pending',
    approvalNote: 'unit test restore',
    startedAt: null,
    finishedAt: null,
    errorMessage: null,
    createdById: user.id,
    createdAt: now,
    backupJob: {
      id: backupJob.id,
      jobType: backupJob.jobType,
      status: backupJob.status,
      storagePath: backupJob.storagePath,
      createdAt: backupJob.createdAt
    },
    createdBy: backupJob.createdBy
  };
  const importJob = {
    id: '33333333-3333-4333-8333-333333333333',
    module: 'customers',
    filePath: 'imports/customers.xlsx',
    status: 'pending',
    totalCount: 10,
    successCount: 8,
    failedCount: 2,
    errorReport: 'reports/customers-errors.xlsx',
    remark: 'unit test import',
    startedAt: null,
    finishedAt: null,
    createdById: user.id,
    createdAt: now,
    createdBy: backupJob.createdBy
  };
  const exportJob = {
    id: '44444444-4444-4444-8444-444444444444',
    module: 'orders',
    exportScope: {},
    fields: ['orderNo'],
    containsSensitive: true,
    status: 'pending',
    filePath: 'exports/orders.xlsx',
    downloadExpiresAt: now,
    startedAt: null,
    finishedAt: null,
    errorMessage: null,
    createdById: user.id,
    createdAt: now,
    createdBy: backupJob.createdBy
  };
  const recycleRecord = {
    id: '55555555-5555-4555-8555-555555555555',
    module: 'customers',
    objectType: 'customer',
    objectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    objectLabel: '测试客户',
    snapshotData: {},
    deletedById: user.id,
    deletedAt: now,
    restoredById: null,
    restoredAt: null,
    deletedBy: backupJob.createdBy,
    restoredBy: null
  };
  const cleanupJob = {
    id: '66666666-6666-4666-8666-666666666666',
    module: 'orders',
    cleanupScope: {},
    status: 'pending',
    affectedCount: 3,
    approvalNote: 'cleanup approval',
    errorMessage: null,
    createdById: user.id,
    createdAt: now,
    finishedAt: null,
    createdBy: backupJob.createdBy
  };
  const duplicateJob = {
    id: '77777777-7777-4777-8777-777777777777',
    module: 'customers',
    matchRule: {},
    primaryObjectId: null,
    duplicateObjectIds: [],
    status: 'pending',
    affectedCount: 2,
    approvalNote: 'duplicate approval',
    errorMessage: null,
    createdById: user.id,
    createdAt: now,
    finishedAt: null,
    createdBy: backupJob.createdBy
  };
  const dictionary = {
    id: '88888888-8888-4888-8888-888888888888',
    group: 'order_status',
    code: 'pending',
    label: '待处理',
    value: 'pending',
    sortOrder: 1,
    status: 'active',
    remark: null,
    createdByUserId: user.id,
    updatedByUserId: user.id,
    createdAt: now,
    updatedAt: now,
    createdBy: backupJob.createdBy,
    updatedBy: backupJob.createdBy
  };
  const systemParameter = {
    id: '99999999-9999-4999-8999-999999999999',
    key: 'data.retention_days',
    value: { days: 180 },
    group: 'data',
    remark: 'retention',
    updatedByUserId: user.id,
    createdAt: now,
    updatedAt: now,
    updatedBy: backupJob.createdBy
  };
  const sensitiveExportFlag = {
    enabled: true,
    deletedAt: null
  };

  function createService() {
    const prisma = {
      $transaction: jest.fn((input: unknown) => {
        if (Array.isArray(input)) return Promise.all(input);
        if (typeof input === 'function') {
          return input(prisma);
        }
        throw new Error('Unexpected transaction input');
      }),
      backupJob: {
        findMany: jest.fn().mockResolvedValue([backupJob]),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...backupJob,
            ...data,
            id: backupJob.id,
            createdAt: now,
            createdBy: backupJob.createdBy
          })
        ),
        findUnique: jest.fn().mockResolvedValue(backupJob),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...backupJob,
            ...data,
            createdBy: backupJob.createdBy
          })
        )
      },
      restoreJob: {
        findMany: jest.fn().mockResolvedValue([restoreJob]),
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue(restoreJob),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...restoreJob,
            ...data,
            createdBy: backupJob.createdBy
          })
        )
      },
      dataImportJob: {
        findMany: jest.fn().mockResolvedValue([importJob]),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...importJob,
            ...data,
            id: importJob.id,
            createdAt: now,
            createdBy: backupJob.createdBy
          })
        ),
        findUnique: jest.fn().mockResolvedValue(importJob),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...importJob,
            ...data,
            createdBy: backupJob.createdBy
          })
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      dataExportJob: {
        findMany: jest.fn().mockResolvedValue([exportJob]),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...exportJob,
            ...data,
            id: exportJob.id,
            createdAt: now,
            createdBy: backupJob.createdBy
          })
        ),
        findUnique: jest.fn().mockResolvedValue(exportJob),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...exportJob,
            ...data,
            createdBy: backupJob.createdBy
          })
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      featureFlag: {
        findUnique: jest.fn().mockResolvedValue(sensitiveExportFlag)
      },
      customer: {
        create: jest.fn().mockResolvedValue({
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
        }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          name: '测试客户',
          deletedAt: now
        }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            name: '测试客户',
            phoneTail: '1234',
            wechat: 'wechat-id',
            tags: ['vip'],
            status: 'active',
            remark: 'unit customer',
            createdAt: now,
            updatedAt: now,
            sourcePlatform: { name: '微信渠道' }
          }
        ]),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            name: '测试客户',
            deletedAt: data.deletedAt ?? now,
            updatedByUserId: data.updatedByUserId
          })
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      sourcePlatform: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }),
        create: jest.fn().mockResolvedValue({
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
        })
      },
      appleAccount: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      appleOrder: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      serviceActivation: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      renewalTask: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      appleAccountActionPlanItem: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      automationTask: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      activeSession: {
        count: jest.fn().mockResolvedValue(4),
        deleteMany: jest.fn().mockResolvedValue({ count: 4 })
      },
      cronJobLog: {
        count: jest.fn().mockResolvedValue(5),
        deleteMany: jest.fn().mockResolvedValue({ count: 5 })
      },
      notificationLog: {
        count: jest.fn().mockResolvedValue(6),
        deleteMany: jest.fn().mockResolvedValue({ count: 6 })
      },
      platformSyncLog: {
        count: jest.fn().mockResolvedValue(7),
        deleteMany: jest.fn().mockResolvedValue({ count: 7 })
      },
      errorLog: {
        count: jest.fn().mockResolvedValue(12),
        deleteMany: jest.fn().mockResolvedValue({ count: 12 })
      },
      appleService: {
        count: jest.fn().mockResolvedValue(0)
      },
      redeemCode: {
        findMany: jest.fn().mockResolvedValue([])
      },
      codePlatformOrder: {
        findMany: jest.fn().mockResolvedValue([])
      },
      recycleBinRecord: {
        findMany: jest.fn().mockResolvedValue([recycleRecord]),
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue(recycleRecord),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...recycleRecord,
            ...data,
            restoredBy: backupJob.createdBy,
            deletedBy: backupJob.createdBy
          })
        ),
        delete: jest.fn().mockResolvedValue(recycleRecord)
      },
      dataCleanupJob: {
        findMany: jest.fn().mockResolvedValue([cleanupJob]),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...cleanupJob,
            ...data,
            id: cleanupJob.id,
            createdAt: now,
            createdBy: backupJob.createdBy
          })
        ),
        findUnique: jest.fn().mockResolvedValue(cleanupJob),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...cleanupJob,
            ...data,
            createdBy: backupJob.createdBy
          })
        )
      },
      duplicateMergeJob: {
        findMany: jest.fn().mockResolvedValue([duplicateJob]),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...duplicateJob,
            ...data,
            id: duplicateJob.id,
            createdAt: now,
            createdBy: backupJob.createdBy
          })
        ),
        findUnique: jest.fn().mockResolvedValue(duplicateJob),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...duplicateJob,
            ...data,
            createdBy: backupJob.createdBy
          })
        )
      },
      dataDictionary: {
        findMany: jest.fn().mockResolvedValue([dictionary]),
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue(dictionary),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...dictionary,
            ...data,
            id: dictionary.id,
            createdAt: now,
            updatedAt: now,
            createdBy: backupJob.createdBy,
            updatedBy: backupJob.createdBy
          })
        ),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...dictionary,
            ...data,
            updatedBy: backupJob.createdBy
          })
        ),
        delete: jest.fn().mockResolvedValue(dictionary)
      },
      systemParameter: {
        findMany: jest.fn().mockResolvedValue([systemParameter]),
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
      service: new DataCenterService(prisma, auditLogsService, notificationsService),
      prisma,
      auditLogsService,
      notificationsService
    };
  }

  it('creates a backup job and writes audit log', async () => {
    const { service, prisma, auditLogsService } = createService();

    const result = await service.createBackupJob(
      {
        jobType: 'database',
        remark: 'unit test backup'
      },
      user
    );

    expect(result.status).toBe('pending');
    expect(prisma.backupJob.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          jobType: 'database',
          status: 'pending',
          remark: 'unit test backup',
          createdById: user.id
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'data',
        action: 'data.backup.create',
        objectType: 'backup_job'
      })
    );
  });

  it('rejects creating a data job as success without running its executor', async () => {
    const { service, prisma } = createService();

    await expect(
      service.createBackupJob({ jobType: 'database', status: 'success' }, user)
    ).rejects.toThrow(
      'backup job must be created as pending; success must be written by a real executor'
    );
    expect(prisma.backupJob.create).not.toHaveBeenCalled();
  });

  it('applies whitelisted backup job sorting', async () => {
    const { service, prisma } = createService();

    const result = await service.listBackupJobs({
      page: 1,
      pageSize: 20,
      status: 'pending',
      jobType: 'database',
      sortBy: 'fileSize',
      sortOrder: 'desc'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(backupJob.id);
    expect(prisma.backupJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'pending',
          jobType: 'database'
        }),
        orderBy: [{ fileSize: 'desc' }, { createdAt: 'desc' }]
      })
    );
  });

  it('executes database backup job through backup script', async () => {
    const backupDir = mkdtempSync(join(tmpdir(), 'data-backup-'));
    const previousBackupDir = process.env.DATA_BACKUP_DIR;
    process.env.DATA_BACKUP_DIR = backupDir;
    const backupFilePath = join(backupDir, 'apple_business-test.dump');
    writeFileSync(backupFilePath, 'postgres backup');
    const { service, prisma, auditLogsService } = createService();
    jest.spyOn(service as unknown as CommandRunner, 'runCommand').mockResolvedValue({
      stdout: `Backup written to ${backupFilePath}\n`,
      stderr: ''
    });

    try {
      const result = await service.executeBackupJob(backupJob.id, user);

      expect(result.status).toBe('success');
      expect(result.storagePath).toBe(backupFilePath);
      expect(result.fileSize).toBe(String(Buffer.byteLength('postgres backup')));
      expect(prisma.backupJob.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'success',
            storagePath: backupFilePath,
            fileSize: BigInt(Buffer.byteLength('postgres backup')),
            finishedAt: expect.any(Date)
          })
        })
      );
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          module: 'data',
          action: 'data.backup.execute.success',
          objectType: 'backup_job'
        })
      );
    } finally {
      if (previousBackupDir === undefined) {
        delete process.env.DATA_BACKUP_DIR;
      } else {
        process.env.DATA_BACKUP_DIR = previousBackupDir;
      }
      rmSync(backupDir, { recursive: true, force: true });
    }
  });

  it('applies whitelisted restore job sorting', async () => {
    const { service, prisma } = createService();

    const result = await service.listRestoreJobs({
      page: 1,
      pageSize: 20,
      status: 'pending',
      sortBy: 'restoreScope',
      sortOrder: 'asc'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(restoreJob.id);
    expect(prisma.restoreJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'pending'
        }),
        orderBy: [{ restoreScope: 'asc' }, { createdAt: 'desc' }]
      })
    );
  });

  it('executes restore drill with strong confirmation', async () => {
    const backupDir = mkdtempSync(join(tmpdir(), 'data-backup-'));
    const previousBackupDir = process.env.DATA_BACKUP_DIR;
    process.env.DATA_BACKUP_DIR = backupDir;
    const backupFilePath = join(backupDir, 'apple_business-test.dump');
    writeFileSync(backupFilePath, 'postgres backup');
    const { service, prisma, auditLogsService } = createService();
    const executableRestoreJob = {
      ...restoreJob,
      status: 'pending',
      backupJob: {
        ...restoreJob.backupJob,
        status: 'success',
        storagePath: backupFilePath
      }
    };
    (prisma.restoreJob.findUnique as jest.Mock).mockResolvedValue(executableRestoreJob);
    (prisma.restoreJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableRestoreJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );
    const runCommandSpy = jest
      .spyOn(service as unknown as CommandRunner, 'runCommand')
      .mockResolvedValue({
        stdout: 'Restore drill completed successfully\n',
        stderr: ''
      });

    try {
      const result = await service.executeRestoreJob(
        restoreJob.id,
        { confirmText: `CONFIRM_RESTORE_DRILL ${restoreJob.id.slice(0, 8)}` },
        user
      );

      expect(result.status).toBe('success');
      expect(runCommandSpy).toHaveBeenCalledWith(
        'bash',
        [expect.stringContaining('scripts/verify-postgres-restore.sh'), backupFilePath],
        expect.objectContaining({
          DATA_BACKUP_DIR: backupDir,
          BACKUP_DIR: backupDir
        })
      );
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          module: 'data',
          action: 'data.restore.execute.success',
          objectType: 'restore_job'
        })
      );
    } finally {
      if (previousBackupDir === undefined) {
        delete process.env.DATA_BACKUP_DIR;
      } else {
        process.env.DATA_BACKUP_DIR = previousBackupDir;
      }
      rmSync(backupDir, { recursive: true, force: true });
    }
  });

  it('rejects restore execution when confirmation text does not match', async () => {
    const { service, prisma } = createService();
    (prisma.restoreJob.findUnique as jest.Mock).mockResolvedValue({
      ...restoreJob,
      backupJob: {
        ...restoreJob.backupJob,
        status: 'success',
        storagePath: 'apple_business-test.dump'
      }
    });

    await expect(
      service.executeRestoreJob(restoreJob.id, { confirmText: 'wrong-confirmation' }, user)
    ).rejects.toThrow('confirmText must be CONFIRM_RESTORE_DRILL 22222222');
  });

  it('applies whitelisted import job sorting', async () => {
    const { service, prisma } = createService();

    const result = await service.listImportJobs({
      page: 1,
      pageSize: 20,
      module: 'customers',
      sortBy: 'failedCount',
      sortOrder: 'desc'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(importJob.id);
    expect(prisma.dataImportJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          module: 'customers'
        }),
        orderBy: [{ failedCount: 'desc' }, { createdAt: 'desc' }]
      })
    );
  });

  it('executes customer import and writes error report for invalid rows', async () => {
    const importDir = mkdtempSync(join(tmpdir(), 'data-import-'));
    const errorDir = mkdtempSync(join(tmpdir(), 'data-import-errors-'));
    const previousImportDir = process.env.DATA_IMPORT_DIR;
    const previousErrorDir = process.env.DATA_IMPORT_ERROR_DIR;
    process.env.DATA_IMPORT_DIR = importDir;
    process.env.DATA_IMPORT_ERROR_DIR = errorDir;
    const { service, prisma, auditLogsService } = createService();
    const fileName = 'customers.csv';
    writeFileSync(
      join(importDir, fileName),
      'name,phone,sourcePlatformName,tags,status\n测试客户,18800001234,微信渠道,"vip|paid",active\n,18800005678,微信渠道,,active\n'
    );
    const executableImportJob = {
      ...importJob,
      module: 'customers',
      filePath: fileName,
      status: 'pending',
      errorReport: null
    };
    (prisma.dataImportJob.findUnique as jest.Mock).mockResolvedValue(executableImportJob);
    (prisma.dataImportJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableImportJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );

    try {
      const result = await service.executeImportJob(importJob.id, user);

      expect(result.status).toBe('success');
      expect(result.totalCount).toBe(2);
      expect(result.successCount).toBe(1);
      expect(result.failedCount).toBe(1);
      expect(result.errorReport).toContain('import-errors-');
      expect(prisma.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: '测试客户',
            phoneTail: '1234',
            tags: ['vip', 'paid'],
            createdByUserId: user.id
          })
        })
      );
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          module: 'data',
          action: 'data.import.execute.success',
          objectType: 'data_import_job'
        })
      );
      const reportPath = join(errorDir, result.errorReport ?? '');
      expect(existsSync(reportPath)).toBe(true);
      expect(readFileSync(reportPath, 'utf8')).toContain('name is required');
    } finally {
      if (previousImportDir === undefined) {
        delete process.env.DATA_IMPORT_DIR;
      } else {
        process.env.DATA_IMPORT_DIR = previousImportDir;
      }
      if (previousErrorDir === undefined) {
        delete process.env.DATA_IMPORT_ERROR_DIR;
      } else {
        process.env.DATA_IMPORT_ERROR_DIR = previousErrorDir;
      }
      rmSync(importDir, { recursive: true, force: true });
      rmSync(errorDir, { recursive: true, force: true });
    }
  });

  it('records audit log when downloading import error report', async () => {
    const errorDir = mkdtempSync(join(tmpdir(), 'data-import-errors-'));
    const previousErrorDir = process.env.DATA_IMPORT_ERROR_DIR;
    process.env.DATA_IMPORT_ERROR_DIR = errorDir;
    const { service, prisma, auditLogsService } = createService();
    const fileName = 'import-errors-test.csv';
    const absolutePath = join(errorDir, fileName);
    writeFileSync(absolutePath, 'lineNumber,message\n2,name is required\n');
    (prisma.dataImportJob.findUnique as jest.Mock).mockResolvedValue({
      ...importJob,
      errorReport: fileName
    });

    try {
      const result = await service.getImportErrorReport(importJob.id, user);

      expect(result.fileName).toBe(fileName);
      expect(result.absolutePath).toBe(absolutePath);
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          module: 'data',
          action: 'data.import.error_report.download',
          objectType: 'data_import_job'
        })
      );
    } finally {
      if (previousErrorDir === undefined) {
        delete process.env.DATA_IMPORT_ERROR_DIR;
      } else {
        process.env.DATA_IMPORT_ERROR_DIR = previousErrorDir;
      }
      rmSync(errorDir, { recursive: true, force: true });
    }
  });

  it('applies whitelisted export job sorting', async () => {
    const { service, prisma } = createService();

    const result = await service.listExportJobs({
      page: 1,
      pageSize: 20,
      containsSensitive: 'true',
      sortBy: 'downloadExpiresAt',
      sortOrder: 'asc'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(exportJob.id);
    expect(prisma.dataExportJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          containsSensitive: true
        }),
        orderBy: [{ downloadExpiresAt: 'asc' }, { createdAt: 'desc' }]
      })
    );
  });

  it('blocks sensitive export jobs when the sensitive export flag is disabled', async () => {
    const { service, prisma } = createService();
    (prisma.featureFlag.findUnique as jest.Mock).mockResolvedValue({
      enabled: false,
      deletedAt: null
    });

    await expect(
      service.createExportJob({ module: 'customers', containsSensitive: true }, user)
    ).rejects.toThrow('敏感字段导出开关未启用');
    await expect(service.executeExportJob(exportJob.id, user)).rejects.toThrow(
      '敏感字段导出开关未启用'
    );
    expect(prisma.dataExportJob.create).not.toHaveBeenCalled();
    expect(prisma.dataExportJob.update).not.toHaveBeenCalled();
  });

  it('blocks sensitive export jobs when the sensitive export flag is missing', async () => {
    const { service, prisma } = createService();
    (prisma.featureFlag.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      service.createExportJob({ module: 'customers', containsSensitive: true }, user)
    ).rejects.toThrow('敏感字段导出开关未启用');
    expect(prisma.dataExportJob.create).not.toHaveBeenCalled();
  });

  it('executes export job and writes a downloadable csv file', async () => {
    const exportDir = mkdtempSync(join(tmpdir(), 'data-export-'));
    const previousExportDir = process.env.DATA_EXPORT_DIR;
    process.env.DATA_EXPORT_DIR = exportDir;
    const { service, prisma, auditLogsService } = createService();
    const executableExportJob = {
      ...exportJob,
      module: 'customers',
      fields: ['name', 'phoneMasked', 'sourcePlatform'],
      status: 'pending'
    };
    (prisma.dataExportJob.findUnique as jest.Mock).mockResolvedValue(executableExportJob);
    (prisma.dataExportJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableExportJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );

    try {
      const result = await service.executeExportJob(exportJob.id, user);

      expect(result.status).toBe('success');
      expect(result.filePath).toContain('customers-');
      expect(prisma.customer.findMany).toHaveBeenCalled();
      expect(prisma.dataExportJob.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'success',
            filePath: expect.stringContaining('customers-'),
            downloadExpiresAt: expect.any(Date),
            finishedAt: expect.any(Date)
          })
        })
      );
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          module: 'data',
          action: 'data.export.execute.success',
          objectType: 'data_export_job'
        })
      );
      const filePath = join(exportDir, result.filePath ?? '');
      expect(existsSync(filePath)).toBe(true);
      expect(readFileSync(filePath, 'utf8')).toContain('测试客户');
    } finally {
      if (previousExportDir === undefined) {
        delete process.env.DATA_EXPORT_DIR;
      } else {
        process.env.DATA_EXPORT_DIR = previousExportDir;
      }
      rmSync(exportDir, { recursive: true, force: true });
    }
  });

  it('records audit log when downloading export file', async () => {
    const exportDir = mkdtempSync(join(tmpdir(), 'data-export-'));
    const previousExportDir = process.env.DATA_EXPORT_DIR;
    process.env.DATA_EXPORT_DIR = exportDir;
    const { service, prisma, auditLogsService } = createService();
    const fileName = 'customers-test.csv';
    const absolutePath = join(exportDir, fileName);
    writeFileSync(absolutePath, 'id,name\n1,测试客户\n');
    (prisma.dataExportJob.findUnique as jest.Mock).mockResolvedValue({
      ...exportJob,
      status: 'success',
      filePath: fileName,
      downloadExpiresAt: new Date(Date.now() + 60 * 60 * 1000)
    });

    try {
      const result = await service.getExportDownload(exportJob.id, user);

      expect(result.fileName).toBe(fileName);
      expect(result.absolutePath).toBe(absolutePath);
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          module: 'data',
          action: 'data.export.download',
          objectType: 'data_export_job'
        })
      );
    } finally {
      if (previousExportDir === undefined) {
        delete process.env.DATA_EXPORT_DIR;
      } else {
        process.env.DATA_EXPORT_DIR = previousExportDir;
      }
      rmSync(exportDir, { recursive: true, force: true });
    }
  });

  it('blocks sensitive export download when the sensitive export flag is disabled', async () => {
    const { service, prisma } = createService();
    (prisma.featureFlag.findUnique as jest.Mock).mockResolvedValue({
      enabled: false,
      deletedAt: null
    });
    (prisma.dataExportJob.findUnique as jest.Mock).mockResolvedValue({
      ...exportJob,
      status: 'success',
      filePath: 'customers-test.csv',
      downloadExpiresAt: new Date(Date.now() + 60 * 60 * 1000)
    });

    await expect(service.getExportDownload(exportJob.id, user)).rejects.toThrow(
      '敏感字段导出开关未启用'
    );
  });

  it('applies whitelisted recycle bin sorting', async () => {
    const { service, prisma } = createService();

    const result = await service.listRecycleBin({
      page: 1,
      pageSize: 20,
      module: 'customers',
      restored: 'false',
      sortBy: 'objectLabel',
      sortOrder: 'asc'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(recycleRecord.id);
    expect(prisma.recycleBinRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          module: 'customers',
          restoredAt: null
        }),
        orderBy: [{ objectLabel: 'asc' }, { deletedAt: 'desc' }]
      })
    );
  });

  it('restores the underlying soft-deleted business record before marking recycle bin restored', async () => {
    const { service, prisma, auditLogsService } = createService();

    const result = await service.restoreRecycleBinRecord(recycleRecord.id, user);

    expect(result.restoredAt).toEqual(expect.any(Date));
    expect(prisma.customer.findUnique).toHaveBeenCalledWith({
      where: { id: recycleRecord.objectId },
      select: { id: true, deletedAt: true }
    });
    expect(prisma.customer.update).toHaveBeenCalledWith({
      where: { id: recycleRecord.objectId },
      data: {
        deletedAt: null,
        updatedByUserId: user.id
      },
      select: { id: true, deletedAt: true, updatedAt: true }
    });
    expect(prisma.recycleBinRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: recycleRecord.id },
        data: expect.objectContaining({
          restoredAt: expect.any(Date),
          restoredById: user.id
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'data',
        action: 'data.recycle_bin.restore',
        objectType: 'recycle_bin_record',
        afterData: expect.objectContaining({
          restoredTarget: expect.objectContaining({
            objectType: 'customer',
            objectId: recycleRecord.objectId
          })
        })
      })
    );
  });

  it('rejects unsupported recycle bin restore without marking restored', async () => {
    const { service, prisma } = createService();
    (prisma.recycleBinRecord.findUnique as jest.Mock).mockResolvedValue({
      ...recycleRecord,
      objectType: 'unsupported_object'
    });

    await expect(service.restoreRecycleBinRecord(recycleRecord.id, user)).rejects.toThrow(
      'Recycle bin restore is not implemented for object type unsupported_object'
    );
    expect(prisma.recycleBinRecord.update).not.toHaveBeenCalled();
  });

  it('applies whitelisted cleanup job sorting', async () => {
    const { service, prisma } = createService();

    const result = await service.listCleanupJobs({
      page: 1,
      pageSize: 20,
      status: 'pending',
      sortBy: 'affectedCount',
      sortOrder: 'desc'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(cleanupJob.id);
    expect(prisma.dataCleanupJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'pending'
        }),
        orderBy: [{ affectedCount: 'desc' }, { createdAt: 'desc' }]
      })
    );
  });

  it('rejects creating cleanup jobs for modules without a real executor', async () => {
    const { service, prisma } = createService();

    await expect(
      service.createCleanupJob({ module: 'orders', cleanupScope: {}, approvalNote: 'unsafe' }, user)
    ).rejects.toThrow(
      'Only restored recycle bin, expired active session, old cron job log, read notification log, old platform sync log, old error log, expired data import file, and expired data export cleanup jobs can be created'
    );
    expect(prisma.dataCleanupJob.create).not.toHaveBeenCalled();
  });

  it('executes recycle bin cleanup by purging restored records only', async () => {
    const { service, prisma, auditLogsService } = createService();
    const executableCleanupJob = {
      ...cleanupJob,
      module: 'recycle_bin',
      cleanupScope: { restoredOnly: true },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(executableCleanupJob);
    (prisma.dataCleanupJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableCleanupJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );

    const result = await service.executeCleanupJob(executableCleanupJob.id, user);

    expect(result.status).toBe('success');
    expect(result.affectedCount).toBe(2);
    expect(prisma.recycleBinRecord.deleteMany).toHaveBeenCalledWith({
      where: { restoredAt: { not: null } }
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'data.cleanup.execute.success',
        objectType: 'data_cleanup_job',
        objectId: executableCleanupJob.id
      })
    );
  });

  it('executes expired data export cleanup by deleting expired files only', async () => {
    const { service, prisma, auditLogsService } = createService();
    const previousExportDir = process.env.DATA_EXPORT_DIR;
    const exportDir = mkdtempSync(join(tmpdir(), 'data-export-cleanup-'));
    const filePath = 'expired-export.csv';
    writeFileSync(join(exportDir, filePath), 'id,name\n1,test\n');
    process.env.DATA_EXPORT_DIR = exportDir;

    const executableCleanupJob = {
      ...cleanupJob,
      module: 'data_exports',
      cleanupScope: { expiredOnly: true, deleteFiles: true },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(executableCleanupJob);
    (prisma.dataCleanupJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableCleanupJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );
    (prisma.dataExportJob.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: exportJob.id,
        filePath
      }
    ]);
    (prisma.dataExportJob.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

    try {
      const result = await service.executeCleanupJob(executableCleanupJob.id, user);

      expect(result.status).toBe('success');
      expect(result.affectedCount).toBe(1);
      expect(existsSync(join(exportDir, filePath))).toBe(false);
      expect(prisma.dataExportJob.findMany).toHaveBeenCalledWith({
        where: {
          status: 'success',
          filePath: { not: null },
          downloadExpiresAt: {
            not: null,
            lt: expect.any(Date)
          }
        },
        select: {
          id: true,
          filePath: true
        }
      });
      expect(prisma.dataExportJob.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: [exportJob.id] }
        },
        data: {
          status: 'cancelled',
          filePath: null,
          errorMessage: 'Expired export file cleaned after download expiry'
        }
      });
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'data.cleanup.execute.success',
          objectType: 'data_cleanup_job',
          objectId: executableCleanupJob.id
        })
      );
    } finally {
      if (previousExportDir === undefined) delete process.env.DATA_EXPORT_DIR;
      else process.env.DATA_EXPORT_DIR = previousExportDir;
      rmSync(exportDir, { recursive: true, force: true });
    }
  });

  it('executes expired data import file cleanup by deleting finished import files only', async () => {
    const { service, prisma, auditLogsService } = createService();
    const previousImportDir = process.env.DATA_IMPORT_DIR;
    const previousErrorDir = process.env.DATA_IMPORT_ERROR_DIR;
    const importDir = mkdtempSync(join(tmpdir(), 'data-import-cleanup-'));
    const errorDir = mkdtempSync(join(tmpdir(), 'data-import-error-cleanup-'));
    const filePath = 'finished-import.csv';
    const errorReport = 'finished-import-errors.csv';
    writeFileSync(join(importDir, filePath), 'name\n测试客户\n');
    writeFileSync(join(errorDir, errorReport), 'lineNumber,message\n2,name is required\n');
    process.env.DATA_IMPORT_DIR = importDir;
    process.env.DATA_IMPORT_ERROR_DIR = errorDir;

    const executableCleanupJob = {
      ...cleanupJob,
      module: 'data_import_files',
      cleanupScope: { finishedOnly: true, deleteFiles: true, retentionDays: 30 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(executableCleanupJob);
    (prisma.dataCleanupJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableCleanupJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );
    (prisma.dataImportJob.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: importJob.id,
        filePath,
        errorReport
      }
    ]);
    (prisma.dataImportJob.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

    try {
      const result = await service.executeCleanupJob(executableCleanupJob.id, user);

      expect(result.status).toBe('success');
      expect(result.affectedCount).toBe(1);
      expect(existsSync(join(importDir, filePath))).toBe(false);
      expect(existsSync(join(errorDir, errorReport))).toBe(false);
      expect(prisma.dataImportJob.findMany).toHaveBeenCalledWith({
        where: {
          status: { in: ['success', 'failed', 'cancelled'] },
          finishedAt: {
            not: null,
            lt: expect.any(Date)
          },
          OR: [{ filePath: { not: null } }, { errorReport: { not: null } }]
        },
        select: {
          id: true,
          filePath: true,
          errorReport: true
        }
      });
      expect(prisma.dataImportJob.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: [importJob.id] }
        },
        data: {
          filePath: null,
          errorReport: null
        }
      });
      expect(auditLogsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'data.cleanup.execute.success',
          objectType: 'data_cleanup_job',
          objectId: executableCleanupJob.id
        })
      );
    } finally {
      if (previousImportDir === undefined) delete process.env.DATA_IMPORT_DIR;
      else process.env.DATA_IMPORT_DIR = previousImportDir;
      if (previousErrorDir === undefined) delete process.env.DATA_IMPORT_ERROR_DIR;
      else process.env.DATA_IMPORT_ERROR_DIR = previousErrorDir;
      rmSync(importDir, { recursive: true, force: true });
      rmSync(errorDir, { recursive: true, force: true });
    }
  });

  it('executes active session cleanup by purging expired sessions only', async () => {
    const { service, prisma, auditLogsService } = createService();
    const executableCleanupJob = {
      ...cleanupJob,
      module: 'active_sessions',
      cleanupScope: { expiredOnly: true },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(executableCleanupJob);
    (prisma.dataCleanupJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableCleanupJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );

    const result = await service.executeCleanupJob(executableCleanupJob.id, user);

    expect(result.status).toBe('success');
    expect(result.affectedCount).toBe(4);
    expect(prisma.activeSession.deleteMany).toHaveBeenCalledWith({
      where: {
        expiresAt: { lt: expect.any(Date) }
      }
    });
    expect(prisma.activeSession.deleteMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          expiresAt: undefined
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'data.cleanup.execute.success',
        objectType: 'data_cleanup_job',
        objectId: executableCleanupJob.id
      })
    );
  });

  it('rejects active session cleanup when scope tries to purge non-expired sessions', async () => {
    const { service, prisma } = createService();
    const unsafeCleanupJob = {
      ...cleanupJob,
      module: 'active_sessions',
      cleanupScope: { expiredOnly: false }
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsafeCleanupJob);

    await expect(service.executeCleanupJob(unsafeCleanupJob.id, user)).rejects.toThrow(
      'Active session cleanup can only purge expired sessions'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.activeSession.deleteMany).not.toHaveBeenCalled();
  });

  it('executes cron job log cleanup by purging old logs only', async () => {
    const { service, prisma, auditLogsService } = createService();
    const executableCleanupJob = {
      ...cleanupJob,
      module: 'cron_job_logs',
      cleanupScope: { oldOnly: true, retentionDays: 365 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(executableCleanupJob);
    (prisma.dataCleanupJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableCleanupJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );

    const result = await service.executeCleanupJob(executableCleanupJob.id, user);

    expect(result.status).toBe('success');
    expect(result.affectedCount).toBe(5);
    expect(prisma.cronJobLog.deleteMany).toHaveBeenCalledWith({
      where: {
        createdAt: { lt: expect.any(Date) }
      }
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'data.cleanup.execute.success',
        objectType: 'data_cleanup_job',
        objectId: executableCleanupJob.id
      })
    );
  });

  it('executes notification log cleanup by purging old read notifications only', async () => {
    const { service, prisma, auditLogsService } = createService();
    const executableCleanupJob = {
      ...cleanupJob,
      module: 'notification_logs',
      cleanupScope: { readOnly: true, retentionDays: 90 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(executableCleanupJob);
    (prisma.dataCleanupJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableCleanupJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );

    const result = await service.executeCleanupJob(executableCleanupJob.id, user);

    expect(result.status).toBe('success');
    expect(result.affectedCount).toBe(6);
    expect(prisma.notificationLog.deleteMany).toHaveBeenCalledWith({
      where: {
        readAt: {
          not: null,
          lt: expect.any(Date)
        }
      }
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'data.cleanup.execute.success',
        objectType: 'data_cleanup_job',
        objectId: executableCleanupJob.id
      })
    );
  });

  it('executes error log cleanup by purging old logs only', async () => {
    const { service, prisma, auditLogsService } = createService();
    const executableCleanupJob = {
      ...cleanupJob,
      module: 'error_logs',
      cleanupScope: { oldOnly: true, retentionDays: 365 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(executableCleanupJob);
    (prisma.dataCleanupJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableCleanupJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );

    const result = await service.executeCleanupJob(executableCleanupJob.id, user);

    expect(result.status).toBe('success');
    expect(result.affectedCount).toBe(12);
    expect(prisma.errorLog.deleteMany).toHaveBeenCalledWith({
      where: {
        occurredAt: { lt: expect.any(Date) }
      }
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'data.cleanup.execute.success',
        objectType: 'data_cleanup_job',
        objectId: executableCleanupJob.id
      })
    );
  });

  it('executes platform sync log cleanup by purging old logs only', async () => {
    const { service, prisma, auditLogsService } = createService();
    const executableCleanupJob = {
      ...cleanupJob,
      module: 'platform_sync_logs',
      cleanupScope: { oldOnly: true, retentionDays: 365 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(executableCleanupJob);
    (prisma.dataCleanupJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableCleanupJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );

    const result = await service.executeCleanupJob(executableCleanupJob.id, user);

    expect(result.status).toBe('success');
    expect(result.affectedCount).toBe(7);
    expect(prisma.platformSyncLog.deleteMany).toHaveBeenCalledWith({
      where: {
        createdAt: { lt: expect.any(Date) }
      }
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'data.cleanup.execute.success',
        objectType: 'data_cleanup_job',
        objectId: executableCleanupJob.id
      })
    );
  });

  it('previews recycle bin cleanup without deleting restored records', async () => {
    const { service, prisma } = createService();
    const previewableCleanupJob = {
      ...cleanupJob,
      module: 'recycle_bin',
      cleanupScope: { restoredOnly: true },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(previewableCleanupJob);
    (prisma.recycleBinRecord.count as jest.Mock).mockResolvedValue(5);

    const result = await service.previewCleanupJob(previewableCleanupJob.id);

    expect(result).toEqual({
      jobId: previewableCleanupJob.id,
      module: 'recycle_bin',
      cleanupScope: { restoredOnly: true },
      estimatedAffectedCount: 5
    });
    expect(prisma.recycleBinRecord.count).toHaveBeenCalledWith({
      where: { restoredAt: { not: null } }
    });
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.recycleBinRecord.deleteMany).not.toHaveBeenCalled();
  });

  it('previews active session cleanup without deleting expired sessions', async () => {
    const { service, prisma } = createService();
    const previewableCleanupJob = {
      ...cleanupJob,
      module: 'active_sessions',
      cleanupScope: { expiredOnly: true },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(previewableCleanupJob);
    (prisma.activeSession.count as jest.Mock).mockResolvedValue(8);

    const result = await service.previewCleanupJob(previewableCleanupJob.id);

    expect(result).toEqual({
      jobId: previewableCleanupJob.id,
      module: 'active_sessions',
      cleanupScope: { expiredOnly: true },
      estimatedAffectedCount: 8
    });
    expect(prisma.activeSession.count).toHaveBeenCalledWith({
      where: { expiresAt: { lt: expect.any(Date) } }
    });
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.activeSession.deleteMany).not.toHaveBeenCalled();
  });

  it('previews cron job log cleanup without deleting logs', async () => {
    const { service, prisma } = createService();
    const previewableCleanupJob = {
      ...cleanupJob,
      module: 'cron_job_logs',
      cleanupScope: { oldOnly: true, retentionDays: 365 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(previewableCleanupJob);
    (prisma.cronJobLog.count as jest.Mock).mockResolvedValue(10);

    const result = await service.previewCleanupJob(previewableCleanupJob.id);

    expect(result).toEqual(
      expect.objectContaining({
        jobId: previewableCleanupJob.id,
        module: 'cron_job_logs',
        cleanupScope: expect.objectContaining({ oldOnly: true, retentionDays: 365 }),
        estimatedAffectedCount: 10
      })
    );
    expect(result.cleanupScope).toEqual(
      expect.objectContaining({
        cutoff: expect.any(String)
      })
    );
    expect(prisma.cronJobLog.count).toHaveBeenCalledWith({
      where: {
        createdAt: { lt: expect.any(Date) }
      }
    });
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.cronJobLog.deleteMany).not.toHaveBeenCalled();
  });

  it('previews notification log cleanup without deleting read notifications', async () => {
    const { service, prisma } = createService();
    const previewableCleanupJob = {
      ...cleanupJob,
      module: 'notification_logs',
      cleanupScope: { readOnly: true, retentionDays: 90 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(previewableCleanupJob);
    (prisma.notificationLog.count as jest.Mock).mockResolvedValue(9);

    const result = await service.previewCleanupJob(previewableCleanupJob.id);

    expect(result).toEqual(
      expect.objectContaining({
        jobId: previewableCleanupJob.id,
        module: 'notification_logs',
        cleanupScope: expect.objectContaining({ readOnly: true, retentionDays: 90 }),
        estimatedAffectedCount: 9
      })
    );
    expect(result.cleanupScope).toEqual(
      expect.objectContaining({
        cutoff: expect.any(String)
      })
    );
    expect(prisma.notificationLog.count).toHaveBeenCalledWith({
      where: {
        readAt: {
          not: null,
          lt: expect.any(Date)
        }
      }
    });
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.notificationLog.deleteMany).not.toHaveBeenCalled();
  });

  it('previews platform sync log cleanup without deleting logs', async () => {
    const { service, prisma } = createService();
    const previewableCleanupJob = {
      ...cleanupJob,
      module: 'platform_sync_logs',
      cleanupScope: { oldOnly: true, retentionDays: 365 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(previewableCleanupJob);
    (prisma.platformSyncLog.count as jest.Mock).mockResolvedValue(11);

    const result = await service.previewCleanupJob(previewableCleanupJob.id);

    expect(result).toEqual(
      expect.objectContaining({
        jobId: previewableCleanupJob.id,
        module: 'platform_sync_logs',
        cleanupScope: expect.objectContaining({ oldOnly: true, retentionDays: 365 }),
        estimatedAffectedCount: 11
      })
    );
    expect(result.cleanupScope).toEqual(
      expect.objectContaining({
        cutoff: expect.any(String)
      })
    );
    expect(prisma.platformSyncLog.count).toHaveBeenCalledWith({
      where: {
        createdAt: { lt: expect.any(Date) }
      }
    });
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.deleteMany).not.toHaveBeenCalled();
  });

  it('previews error log cleanup without deleting logs', async () => {
    const { service, prisma } = createService();
    const previewableCleanupJob = {
      ...cleanupJob,
      module: 'error_logs',
      cleanupScope: { oldOnly: true, retentionDays: 365 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(previewableCleanupJob);
    (prisma.errorLog.count as jest.Mock).mockResolvedValue(13);

    const result = await service.previewCleanupJob(previewableCleanupJob.id);

    expect(result).toEqual(
      expect.objectContaining({
        jobId: previewableCleanupJob.id,
        module: 'error_logs',
        cleanupScope: expect.objectContaining({ oldOnly: true, retentionDays: 365 }),
        estimatedAffectedCount: 13
      })
    );
    expect(result.cleanupScope).toEqual(
      expect.objectContaining({
        cutoff: expect.any(String)
      })
    );
    expect(prisma.errorLog.count).toHaveBeenCalledWith({
      where: {
        occurredAt: { lt: expect.any(Date) }
      }
    });
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.errorLog.deleteMany).not.toHaveBeenCalled();
  });

  it('previews expired data export cleanup without deleting export files', async () => {
    const { service, prisma } = createService();
    const previousExportDir = process.env.DATA_EXPORT_DIR;
    const exportDir = mkdtempSync(join(tmpdir(), 'data-export-preview-'));
    const filePath = 'preview-expired-export.csv';
    writeFileSync(join(exportDir, filePath), 'id,name\n1,test\n');
    process.env.DATA_EXPORT_DIR = exportDir;
    const previewableCleanupJob = {
      ...cleanupJob,
      module: 'data_exports',
      cleanupScope: { expiredOnly: true, deleteFiles: true },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(previewableCleanupJob);
    (prisma.dataExportJob.count as jest.Mock).mockResolvedValueOnce(3);

    try {
      const result = await service.previewCleanupJob(previewableCleanupJob.id);

      expect(result).toEqual(
        expect.objectContaining({
          jobId: previewableCleanupJob.id,
          module: 'data_exports',
          cleanupScope: expect.objectContaining({ expiredOnly: true, deleteFiles: true }),
          estimatedAffectedCount: 3
        })
      );
      expect(result.cleanupScope).toEqual(
        expect.objectContaining({
          cutoff: expect.any(String)
        })
      );
      expect(prisma.dataExportJob.count).toHaveBeenCalledWith({
        where: {
          status: 'success',
          filePath: { not: null },
          downloadExpiresAt: {
            not: null,
            lt: expect.any(Date)
          }
        }
      });
      expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
      expect(prisma.dataExportJob.updateMany).not.toHaveBeenCalled();
      expect(existsSync(join(exportDir, filePath))).toBe(true);
    } finally {
      if (previousExportDir === undefined) delete process.env.DATA_EXPORT_DIR;
      else process.env.DATA_EXPORT_DIR = previousExportDir;
      rmSync(exportDir, { recursive: true, force: true });
    }
  });

  it('previews expired data import file cleanup without deleting import files', async () => {
    const { service, prisma } = createService();
    const previousImportDir = process.env.DATA_IMPORT_DIR;
    const importDir = mkdtempSync(join(tmpdir(), 'data-import-preview-'));
    const filePath = 'preview-finished-import.csv';
    writeFileSync(join(importDir, filePath), 'name\n测试客户\n');
    process.env.DATA_IMPORT_DIR = importDir;
    const previewableCleanupJob = {
      ...cleanupJob,
      module: 'data_import_files',
      cleanupScope: { finishedOnly: true, deleteFiles: true, retentionDays: 30 },
      affectedCount: 0
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(previewableCleanupJob);
    (prisma.dataImportJob.count as jest.Mock).mockResolvedValueOnce(4);

    try {
      const result = await service.previewCleanupJob(previewableCleanupJob.id);

      expect(result).toEqual(
        expect.objectContaining({
          jobId: previewableCleanupJob.id,
          module: 'data_import_files',
          cleanupScope: expect.objectContaining({
            finishedOnly: true,
            deleteFiles: true,
            retentionDays: 30
          }),
          estimatedAffectedCount: 4
        })
      );
      expect(result.cleanupScope).toEqual(
        expect.objectContaining({
          cutoff: expect.any(String)
        })
      );
      expect(prisma.dataImportJob.count).toHaveBeenCalledWith({
        where: {
          status: { in: ['success', 'failed', 'cancelled'] },
          finishedAt: {
            not: null,
            lt: expect.any(Date)
          },
          OR: [{ filePath: { not: null } }, { errorReport: { not: null } }]
        }
      });
      expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
      expect(prisma.dataImportJob.updateMany).not.toHaveBeenCalled();
      expect(existsSync(join(importDir, filePath))).toBe(true);
    } finally {
      if (previousImportDir === undefined) delete process.env.DATA_IMPORT_DIR;
      else process.env.DATA_IMPORT_DIR = previousImportDir;
      rmSync(importDir, { recursive: true, force: true });
    }
  });

  it('rejects cleanup preview for modules without a real previewer', async () => {
    const { service, prisma } = createService();
    const unsupportedCleanupJob = {
      ...cleanupJob,
      module: 'orders',
      cleanupScope: {}
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsupportedCleanupJob);

    await expect(service.previewCleanupJob(unsupportedCleanupJob.id)).rejects.toThrow(
      'Only restored recycle bin, expired active session, old cron job log, read notification log, old platform sync log, old error log, expired data import file, and expired data export cleanup preview is supported'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.recycleBinRecord.deleteMany).not.toHaveBeenCalled();
    expect(prisma.activeSession.deleteMany).not.toHaveBeenCalled();
    expect(prisma.cronJobLog.deleteMany).not.toHaveBeenCalled();
    expect(prisma.notificationLog.deleteMany).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.deleteMany).not.toHaveBeenCalled();
    expect(prisma.errorLog.deleteMany).not.toHaveBeenCalled();
    expect(prisma.dataImportJob.updateMany).not.toHaveBeenCalled();
    expect(prisma.dataExportJob.updateMany).not.toHaveBeenCalled();
  });

  it('rejects data import file cleanup when scope tries to purge unfinished imports', async () => {
    const { service, prisma } = createService();
    const unsafeCleanupJob = {
      ...cleanupJob,
      module: 'data_import_files',
      cleanupScope: { finishedOnly: false, deleteFiles: true, retentionDays: 30 }
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsafeCleanupJob);

    await expect(service.executeCleanupJob(unsafeCleanupJob.id, user)).rejects.toThrow(
      'Data import file cleanup can only purge finished import files'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.dataImportJob.findMany).not.toHaveBeenCalled();
    expect(prisma.dataImportJob.updateMany).not.toHaveBeenCalled();
  });

  it('rejects data export cleanup when scope tries to purge active export files', async () => {
    const { service, prisma } = createService();
    const unsafeCleanupJob = {
      ...cleanupJob,
      module: 'data_exports',
      cleanupScope: { expiredOnly: false, deleteFiles: true }
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsafeCleanupJob);

    await expect(service.executeCleanupJob(unsafeCleanupJob.id, user)).rejects.toThrow(
      'Data export cleanup can only purge expired export files'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.dataExportJob.findMany).not.toHaveBeenCalled();
    expect(prisma.dataExportJob.updateMany).not.toHaveBeenCalled();
  });

  it('rejects notification log cleanup when scope tries to purge unread notifications', async () => {
    const { service, prisma } = createService();
    const unsafeCleanupJob = {
      ...cleanupJob,
      module: 'notification_logs',
      cleanupScope: { readOnly: false, retentionDays: 90 }
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsafeCleanupJob);

    await expect(service.executeCleanupJob(unsafeCleanupJob.id, user)).rejects.toThrow(
      'Notification log cleanup can only purge read notifications'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.notificationLog.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects notification log cleanup when retention window is too short', async () => {
    const { service, prisma } = createService();
    const unsafeCleanupJob = {
      ...cleanupJob,
      module: 'notification_logs',
      cleanupScope: { readOnly: true, retentionDays: 7 }
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsafeCleanupJob);

    await expect(service.executeCleanupJob(unsafeCleanupJob.id, user)).rejects.toThrow(
      'retentionDays must be an integer between 30 and 3650'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.notificationLog.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects platform sync log cleanup when scope tries to purge recent logs', async () => {
    const { service, prisma } = createService();
    const unsafeCleanupJob = {
      ...cleanupJob,
      module: 'platform_sync_logs',
      cleanupScope: { oldOnly: false, retentionDays: 365 }
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsafeCleanupJob);

    await expect(service.executeCleanupJob(unsafeCleanupJob.id, user)).rejects.toThrow(
      'Platform sync log cleanup can only purge old logs'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects cron job log cleanup when scope tries to purge recent logs', async () => {
    const { service, prisma } = createService();
    const unsafeCleanupJob = {
      ...cleanupJob,
      module: 'cron_job_logs',
      cleanupScope: { oldOnly: false, retentionDays: 365 }
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsafeCleanupJob);

    await expect(service.executeCleanupJob(unsafeCleanupJob.id, user)).rejects.toThrow(
      'Cron job log cleanup can only purge old logs'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.cronJobLog.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects error log cleanup when retention window is too short', async () => {
    const { service, prisma } = createService();
    const unsafeCleanupJob = {
      ...cleanupJob,
      module: 'error_logs',
      cleanupScope: { oldOnly: true, retentionDays: 30 }
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsafeCleanupJob);

    await expect(service.executeCleanupJob(unsafeCleanupJob.id, user)).rejects.toThrow(
      'retentionDays must be an integer between 180 and 3650'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.errorLog.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects platform sync log cleanup when retention window is too short', async () => {
    const { service, prisma } = createService();
    const unsafeCleanupJob = {
      ...cleanupJob,
      module: 'platform_sync_logs',
      cleanupScope: { oldOnly: true, retentionDays: 30 }
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsafeCleanupJob);

    await expect(service.executeCleanupJob(unsafeCleanupJob.id, user)).rejects.toThrow(
      'retentionDays must be an integer between 180 and 3650'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects cleanup execution for modules without a real executor', async () => {
    const { service, prisma } = createService();
    const unsupportedCleanupJob = {
      ...cleanupJob,
      module: 'orders',
      cleanupScope: {}
    };
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(unsupportedCleanupJob);

    await expect(service.executeCleanupJob(unsupportedCleanupJob.id, user)).rejects.toThrow(
      'Only restored recycle bin, expired active session, old cron job log, read notification log, old platform sync log, old error log, expired data import file, and expired data export cleanup execution are supported'
    );
    expect(prisma.dataCleanupJob.update).not.toHaveBeenCalled();
    expect(prisma.recycleBinRecord.deleteMany).not.toHaveBeenCalled();
    expect(prisma.activeSession.deleteMany).not.toHaveBeenCalled();
    expect(prisma.cronJobLog.deleteMany).not.toHaveBeenCalled();
    expect(prisma.notificationLog.deleteMany).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.deleteMany).not.toHaveBeenCalled();
    expect(prisma.errorLog.deleteMany).not.toHaveBeenCalled();
    expect(prisma.dataImportJob.updateMany).not.toHaveBeenCalled();
    expect(prisma.dataExportJob.updateMany).not.toHaveBeenCalled();
  });

  it('applies whitelisted duplicate merge job sorting', async () => {
    const { service, prisma } = createService();

    const result = await service.listDuplicateMergeJobs({
      page: 1,
      pageSize: 20,
      module: 'customers',
      sortBy: 'primaryObjectId',
      sortOrder: 'asc'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(duplicateJob.id);
    expect(prisma.duplicateMergeJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          module: 'customers'
        }),
        orderBy: [{ primaryObjectId: 'asc' }, { createdAt: 'desc' }]
      })
    );
  });

  it('creates customer duplicate merge jobs with a real executor boundary', async () => {
    const { service, prisma, auditLogsService } = createService();
    const primaryCustomerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const duplicateCustomerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    const result = await service.createDuplicateMergeJob(
      {
        module: 'customer',
        primaryObjectId: primaryCustomerId,
        duplicateObjectIds: [duplicateCustomerId],
        approvalNote: 'same customer'
      },
      user
    );

    expect(result.module).toBe('customers');
    expect(result.status).toBe('pending');
    expect(prisma.duplicateMergeJob.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          module: 'customers',
          primaryObjectId: primaryCustomerId,
          duplicateObjectIds: [duplicateCustomerId],
          status: 'pending'
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'data.duplicate_merge.create',
        objectType: 'duplicate_merge_job'
      })
    );
  });

  it('rejects creating duplicate merge jobs for modules without a real executor', async () => {
    const { service, prisma } = createService();

    await expect(
      service.createDuplicateMergeJob(
        {
          module: 'orders',
          primaryObjectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          duplicateObjectIds: ['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']
        },
        user
      )
    ).rejects.toThrow('Only customer duplicate merge jobs can be created');
    expect(prisma.duplicateMergeJob.create).not.toHaveBeenCalled();
  });

  it('executes customer duplicate merge by migrating references and soft deleting duplicates', async () => {
    const { service, prisma, auditLogsService } = createService();
    const primaryCustomerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const duplicateCustomerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const executableDuplicateJob = {
      ...duplicateJob,
      primaryObjectId: primaryCustomerId,
      duplicateObjectIds: [duplicateCustomerId],
      affectedCount: 0
    };
    (prisma.duplicateMergeJob.findUnique as jest.Mock).mockResolvedValue(executableDuplicateJob);
    (prisma.duplicateMergeJob.update as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({
        ...executableDuplicateJob,
        ...data,
        createdBy: backupJob.createdBy
      })
    );
    (prisma.customer.findUnique as jest.Mock).mockResolvedValue({
      id: primaryCustomerId,
      deletedAt: null
    });
    (prisma.customer.findMany as jest.Mock).mockResolvedValue([
      {
        id: duplicateCustomerId,
        deletedAt: null
      }
    ]);

    const result = await service.executeDuplicateMergeJob(executableDuplicateJob.id, user);

    expect(result.status).toBe('success');
    expect(result.affectedCount).toBe(7);
    expect(prisma.appleOrder.updateMany).toHaveBeenCalledWith({
      where: { customerId: { in: [duplicateCustomerId] } },
      data: { customerId: primaryCustomerId, updatedByUserId: user.id }
    });
    expect(prisma.serviceActivation.updateMany).toHaveBeenCalledWith({
      where: { customerId: { in: [duplicateCustomerId] } },
      data: { customerId: primaryCustomerId }
    });
    expect(prisma.appleAccount.updateMany).toHaveBeenCalledWith({
      where: { soldCustomerId: { in: [duplicateCustomerId] } },
      data: { soldCustomerId: primaryCustomerId, updatedByUserId: user.id }
    });
    expect(prisma.renewalTask.updateMany).toHaveBeenCalledWith({
      where: { customerId: { in: [duplicateCustomerId] } },
      data: { customerId: primaryCustomerId }
    });
    expect(prisma.appleAccountActionPlanItem.updateMany).toHaveBeenCalledWith({
      where: { customerId: { in: [duplicateCustomerId] } },
      data: { customerId: primaryCustomerId }
    });
    expect(prisma.automationTask.updateMany).toHaveBeenCalledWith({
      where: { customerId: { in: [duplicateCustomerId] } },
      data: { customerId: primaryCustomerId }
    });
    expect(prisma.customer.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [duplicateCustomerId] }, deletedAt: null },
        data: expect.objectContaining({
          deletedAt: expect.any(Date),
          updatedByUserId: user.id
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'data.duplicate_merge.execute.success',
        objectType: 'duplicate_merge_job',
        objectId: executableDuplicateJob.id
      })
    );
  });

  it('rejects duplicate merge execution for modules without a real executor', async () => {
    const { service, prisma } = createService();
    const unsupportedDuplicateJob = {
      ...duplicateJob,
      module: 'common',
      primaryObjectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      duplicateObjectIds: ['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']
    };
    (prisma.duplicateMergeJob.findUnique as jest.Mock).mockResolvedValue(unsupportedDuplicateJob);

    await expect(
      service.executeDuplicateMergeJob(unsupportedDuplicateJob.id, user)
    ).rejects.toThrow('Only customer duplicate merge execution is supported');
    expect(prisma.duplicateMergeJob.update).not.toHaveBeenCalled();
  });

  it('applies whitelisted dictionary sorting', async () => {
    const { service, prisma } = createService();

    const result = await service.listDictionaries({
      page: 1,
      pageSize: 20,
      status: 'active',
      sortBy: 'label',
      sortOrder: 'desc'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(dictionary.id);
    expect(prisma.dataDictionary.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'active'
        }),
        orderBy: [{ label: 'desc' }, { group: 'asc' }, { sortOrder: 'asc' }, { code: 'asc' }]
      })
    );
  });

  it('deletes a dictionary and writes audit log', async () => {
    const { service, prisma, auditLogsService } = createService();

    const result = await service.deleteDictionary(dictionary.id, user);

    expect(result).toEqual({ deleted: true });
    expect(prisma.dataDictionary.delete).toHaveBeenCalledWith({
      where: { id: dictionary.id }
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'data',
        action: 'data.dictionary.delete',
        objectType: 'data_dictionary',
        objectId: dictionary.id,
        afterData: undefined
      })
    );
  });

  it('blocks deleting an Apple service category while services still use it', async () => {
    const { service, prisma } = createService();
    const categoryDictionary = {
      ...dictionary,
      group: 'apple.service.categories',
      code: 'chatgpt',
      label: 'ChatGPT',
      value: 'ChatGPT'
    };
    prisma.dataDictionary.findUnique = jest.fn().mockResolvedValue(categoryDictionary);
    prisma.appleService.count = jest.fn().mockResolvedValue(2);

    await expect(service.deleteDictionary(categoryDictionary.id, user)).rejects.toThrow(
      'Apple ID 业务分类已被业务使用'
    );
    expect(prisma.dataDictionary.delete).not.toHaveBeenCalled();
  });

  it('applies whitelisted system parameter sorting', async () => {
    const { service, prisma } = createService();

    const result = await service.listSystemParameters({
      page: 1,
      pageSize: 20,
      group: 'data',
      sortBy: 'updatedAt',
      sortOrder: 'desc'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe(systemParameter.id);
    expect(prisma.systemParameter.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          group: 'data'
        }),
        orderBy: [{ updatedAt: 'desc' }, { group: 'asc' }, { key: 'asc' }]
      })
    );
  });

  it('triggers backup failure notification when backup status becomes failed', async () => {
    const { service, prisma, notificationsService } = createService();

    const result = await service.updateBackupJobStatus(
      backupJob.id,
      {
        status: 'failed',
        errorMessage: 'disk full'
      },
      user
    );

    expect(result.status).toBe('failed');
    expect(prisma.backupJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'failed',
          errorMessage: 'disk full',
          finishedAt: expect.any(Date)
        })
      })
    );
    expect(notificationsService.triggerEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCode: 'ops.backup.failed',
        module: 'ops',
        title: '备份失败'
      })
    );
  });

  it('rejects manual success status for executor-backed data jobs', async () => {
    const { service } = createService();

    await expect(
      service.updateBackupJobStatus(backupJob.id, { status: 'success' }, user)
    ).rejects.toThrow('success must be written by a real executor');
    await expect(
      service.updateRestoreJobStatus(restoreJob.id, { status: 'success' }, user)
    ).rejects.toThrow('success must be written by a real executor');
    await expect(
      service.updateImportJobStatus(importJob.id, { status: 'success' }, user)
    ).rejects.toThrow('success must be written by a real executor');
    await expect(
      service.updateExportJobStatus(exportJob.id, { status: 'success' }, user)
    ).rejects.toThrow('success must be written by a real executor');
  });

  it('rejects manual success status for placeholder cleanup and merge jobs', async () => {
    const { service, prisma } = createService();
    (prisma.dataCleanupJob.findUnique as jest.Mock).mockResolvedValue(cleanupJob);
    (prisma.duplicateMergeJob.findUnique as jest.Mock).mockResolvedValue(duplicateJob);

    await expect(
      service.updateCleanupJobStatus(cleanupJob.id, { status: 'success' }, user)
    ).rejects.toThrow('success must be written by a real executor');
    await expect(
      service.updateDuplicateMergeJobStatus(duplicateJob.id, { status: 'success' }, user)
    ).rejects.toThrow('success must be written by a real executor');
  });
});
