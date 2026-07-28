import { Prisma as PrismaNamespace } from '@prisma/client';
import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OpsService } from './ops.service';

describe('OpsService', () => {
  const now = new Date('2026-06-18T00:00:00.000Z');
  const user = {
    id: '33333333-3333-4333-8333-333333333333',
    username: 'admin',
    displayName: '管理员',
    roles: ['admin'],
    permissions: []
  };

  function createService() {
    const healthSnapshot = {
      id: '11111111-1111-4111-8111-111111111111',
      apiStatus: 'normal',
      dbStatus: 'normal',
      redisStatus: 'normal',
      storageStatus: 'normal',
      queueStatus: 'warning',
      workerStatus: 'normal',
      diskUsage: null,
      metrics: {},
      checkedAt: now
    };
    const queueLog = {
      id: '22222222-2222-4222-8222-222222222222',
      queueName: 'apple_automation',
      waitingCount: 100,
      activeCount: 0,
      failedCount: 0,
      delayedCount: 0,
      status: 'warning',
      checkedAt: now
    };
    const platformLog = {
      id: '44444444-4444-4444-8444-444444444444',
      platform: 'telegram',
      syncType: 'test',
      status: 'failed',
      requestCount: 1,
      errorRate: new PrismaNamespace.Decimal(1),
      errorMessage: 'not configured',
      startedAt: now,
      finishedAt: now,
      metadata: {},
      createdAt: now
    };
    const platformSuccessLog = {
      id: '44444444-4444-4444-8444-555555555555',
      platform: 'telegram',
      syncType: 'send_message',
      status: 'success',
      requestCount: 4,
      errorRate: new PrismaNamespace.Decimal(0),
      errorMessage: null,
      startedAt: now,
      finishedAt: now,
      metadata: {},
      createdAt: now
    };
    const platformRetryLog = {
      id: '44444444-4444-4444-8444-666666666666',
      platform: 'telegram',
      syncType: 'delivery_retry',
      status: 'failed',
      requestCount: 2,
      errorRate: new PrismaNamespace.Decimal(1),
      errorMessage: 'retry failed',
      startedAt: now,
      finishedAt: now,
      metadata: { retryCount: 1 },
      createdAt: now
    };
    const systemParameters = new Map<string, Record<string, unknown>>();
    systemParameters.set('platform_auth_telegram', {
      id: '77777777-7777-4777-8777-777777777777',
      key: 'platform_auth_telegram',
      value: {
        authMode: 'oauth',
        appKeyEncrypted: 'encrypted:telegram-client-id',
        appSecretEncrypted: 'encrypted:telegram-client-secret',
        accessTokenEncrypted: 'encrypted:access-token-123456',
        refreshTokenEncrypted: 'encrypted:refresh-token-654321',
        refreshTokenTail: '4321',
        tokenUrl: 'https://auth.vendor.test/oauth/token'
      },
      group: 'platform_auth',
      remark: 'Telegram 授权配置',
      updatedByUserId: user.id,
      createdAt: now,
      updatedAt: now
    });
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ ok: 1 }]),
      $transaction: jest.fn((input: unknown) => {
        if (Array.isArray(input)) return Promise.all(input);
        throw new Error('Unexpected transaction input');
      }),
      automationTask: {
        count: jest
          .fn()
          .mockResolvedValueOnce(100)
          .mockResolvedValueOnce(0)
          .mockResolvedValueOnce(0)
          .mockResolvedValueOnce(0),
        findMany: jest.fn().mockResolvedValue([])
      },
      systemHealthSnapshot: {
        create: jest.fn().mockResolvedValue(healthSnapshot)
      },
      queueStatusLog: {
        create: jest.fn().mockResolvedValue(queueLog)
      },
      platformSyncLog: {
        findFirst: jest.fn().mockResolvedValue(platformLog),
        findMany: jest.fn().mockResolvedValue([platformLog, platformSuccessLog, platformRetryLog]),
        aggregate: jest.fn().mockResolvedValue({
          _sum: { requestCount: 3 },
          _avg: { errorRate: new PrismaNamespace.Decimal('0.33') }
        }),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: '44444444-4444-4444-8444-777777777777',
            platform: data.platform,
            syncType: data.syncType,
            status: data.status,
            requestCount: data.requestCount,
            errorRate: data.errorRate,
            errorMessage: data.errorMessage ?? null,
            startedAt: data.startedAt ?? now,
            finishedAt: data.finishedAt ?? now,
            metadata: data.metadata ?? {},
            createdAt: now
          })
        )
      },
      telegramConfig: {
        count: jest.fn().mockResolvedValue(0)
      },
      notificationRule: {
        findUnique: jest.fn().mockResolvedValue({ lastTriggeredAt: null })
      },
      systemParameter: {
        findUnique: jest.fn(async (args: { where?: { key?: string } }) => {
          return args.where?.key ? (systemParameters.get(args.where.key) ?? null) : null;
        }),
        findMany: jest.fn(async (args?: { where?: { key?: { in?: string[] } } }) => {
          const keys = args?.where?.key?.in;
          if (!keys) return Array.from(systemParameters.values());
          return keys.map((key) => systemParameters.get(key)).filter(Boolean);
        }),
        update: jest.fn().mockResolvedValue({
          id: '77777777-7777-4777-8777-777777777777',
          key: 'platform_oauth_state_telegram_hash-state-123',
          value: {},
          group: 'platform_oauth_state',
          remark: 'Telegram OAuth state',
          updatedByUserId: null,
          createdAt: now,
          updatedAt: now
        }),
        upsert: jest.fn(
          async (args: {
            where: { key: string };
            update: Record<string, unknown>;
            create: Record<string, unknown>;
          }) => {
            const existing = systemParameters.get(args.where.key);
            const parameter = {
              id:
                typeof existing?.id === 'string'
                  ? existing.id
                  : '77777777-7777-4777-8777-777777777777',
              ...(existing ?? {}),
              ...(existing ? args.update : args.create),
              key: args.where.key,
              createdAt: existing?.createdAt ?? now,
              updatedAt: now
            };
            systemParameters.set(args.where.key, parameter);
            return parameter;
          }
        )
      }
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({})
    } as unknown as AuditLogsService;
    const notificationsService = {
      triggerEvent: jest.fn().mockResolvedValue({})
    } as unknown as NotificationsService;
    const fieldEncryptionService = {
      encrypt: jest.fn((value: string | null | undefined) => (value ? `encrypted:${value}` : null)),
      decrypt: jest.fn((value: string | null | undefined) =>
        value ? value.replace(/^encrypted:/, '') : null
      ),
      hash: jest.fn((value: string | null | undefined) => (value ? `hash-${value}` : null))
    } as unknown as FieldEncryptionService;

    return {
      service: new OpsService(
        prisma,
        auditLogsService,
        notificationsService,
        fieldEncryptionService
      ),
      prisma,
      auditLogsService,
      notificationsService,
      fieldEncryptionService
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function withEnv(name: string, value: string | undefined) {
    const previous = process.env[name];
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
    return () => {
      if (previous === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = previous;
      }
    };
  }

  function appleActionWorkerConfigFingerprint(
    command: string,
    args: string[],
    timeoutMs = 180_000
  ) {
    return `sha256:${createHash('sha256')
      .update(
        JSON.stringify({
          command,
          args,
          timeoutMs,
          fingerprintSource: appleActionWorkerFingerprintSource()
        })
      )
      .digest('hex')}`;
  }

  function appleBalanceWorkerConfigFingerprint(
    command: string,
    args: string[],
    timeoutMs = 180_000
  ) {
    return `sha256:${createHash('sha256')
      .update(
        JSON.stringify({
          command,
          args,
          timeoutMs,
          fingerprintSource: appleBalanceWorkerFingerprintSource()
        })
      )
      .digest('hex')}`;
  }

  function hashNullableEnvValue(value: string | undefined) {
    const normalized = typeof value === 'string' && value.trim() ? value.trim() : null;
    return normalized ? `sha256:${createHash('sha256').update(normalized).digest('hex')}` : null;
  }

  function envFlagEnabled(value: string | undefined) {
    return ['1', 'true', 'yes', 'on'].includes((value ?? '').trim().toLowerCase());
  }

  function appleActionWorkerFingerprintSource() {
    return {
      signInUrlHash: hashNullableEnvValue(
        process.env.APPLE_ACTION_WORKER_SIGN_IN_URL ??
          process.env.APPLE_WEB_CHECK_SIGN_IN_URL ??
          'https://account.apple.com/sign-in'
      ),
      checkRenewalUrlHash: hashNullableEnvValue(
        process.env.APPLE_ACTION_WORKER_CHECK_RENEWAL_URL ??
          'https://account.apple.com/account/manage'
      ),
      checkRenewalSuccessSelectorHash: hashNullableEnvValue(
        process.env.APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR
      ),
      sessionDirHash: hashNullableEnvValue(
        process.env.APPLE_ACTION_WORKER_SESSION_DIR ?? '.runtime/apple-action-sessions'
      ),
      proxyServerHash: hashNullableEnvValue(
        process.env.APPLE_ACTION_WORKER_PROXY_SERVER ?? process.env.APPLE_WEB_CHECK_PROXY_SERVER
      ),
      headless: process.env.APPLE_ACTION_WORKER_HEADLESS !== 'false',
      allowDestructiveRecipes: envFlagEnabled(
        process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES
      ),
      recipeHashes: {
        topup: hashNullableEnvValue(process.env.APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON),
        cancelSubscription: hashNullableEnvValue(
          process.env.APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON
        ),
        changePhone: hashNullableEnvValue(process.env.APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON),
        changeSecurity: hashNullableEnvValue(
          process.env.APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON
        )
      }
    };
  }

  function appleBalanceWorkerFingerprintSource() {
    return {
      signInUrlHash: hashNullableEnvValue(
        process.env.APPLE_BALANCE_WORKER_SIGN_IN_URL ??
          process.env.APPLE_WEB_CHECK_SIGN_IN_URL ??
          'https://account.apple.com/sign-in'
      ),
      balanceUrlHash: hashNullableEnvValue(
        process.env.APPLE_BALANCE_WORKER_BALANCE_URL ?? 'https://account.apple.com/account/manage'
      ),
      balanceSelectorHash: hashNullableEnvValue(process.env.APPLE_BALANCE_WORKER_BALANCE_SELECTOR),
      sessionDirHash: hashNullableEnvValue(
        process.env.APPLE_BALANCE_WORKER_SESSION_DIR ?? '.runtime/apple-account-balance-sessions'
      ),
      proxyServerHash: hashNullableEnvValue(
        process.env.APPLE_BALANCE_WORKER_PROXY_SERVER ?? process.env.APPLE_WEB_CHECK_PROXY_SERVER
      ),
      headless: process.env.APPLE_BALANCE_WORKER_HEADLESS !== 'false'
    };
  }

  function appleWebWorkerConfigFingerprint(overrides: Record<string, string | undefined> = {}) {
    const getEnv = (key: string) => overrides[key] ?? process.env[key];
    const normalize = (value: string | undefined) =>
      typeof value === 'string' && value.trim() ? value.trim() : null;
    const hash = (value: string) => createHash('sha256').update(value).digest('hex');
    const timeoutValue = Number(getEnv('APPLE_WEB_CHECK_TIMEOUT_MS'));
    const timeoutMs =
      Number.isFinite(timeoutValue) && timeoutValue >= 10_000 ? Math.floor(timeoutValue) : 45_000;
    const configuredIpCheckUrl = normalize(getEnv('APPLE_WEB_CHECK_IP_CHECK_URL'));
    const fallbackGatewayRegions = Array.from(
      new Set(
        (getEnv('APPLE_WEB_CHECK_GATEWAY_REGIONS') ?? '')
          .split(',')
          .map((item) => item.trim().toUpperCase())
          .filter(Boolean)
      )
    ).sort();

    const source = {
      adapterVersion: normalize(getEnv('APPLE_WEB_CHECK_ADAPTER_VERSION')) ?? 'apple-web-v1',
      headless: getEnv('APPLE_WEB_CHECK_HEADLESS') !== 'false',
      timeoutMs,
      sessionDir: normalize(getEnv('APPLE_WEB_CHECK_SESSION_DIR')) ?? '.runtime/apple-web-sessions',
      proxyServerHash: normalize(getEnv('APPLE_WEB_CHECK_PROXY_SERVER'))
        ? hash(normalize(getEnv('APPLE_WEB_CHECK_PROXY_SERVER')) as string)
        : null,
      singBoxApiUrlHash: normalize(getEnv('APPLE_WEB_CHECK_SING_BOX_API_URL'))
        ? hash(normalize(getEnv('APPLE_WEB_CHECK_SING_BOX_API_URL')) as string)
        : null,
      singBoxApiSecretHash: normalize(getEnv('APPLE_WEB_CHECK_SING_BOX_API_SECRET'))
        ? hash(normalize(getEnv('APPLE_WEB_CHECK_SING_BOX_API_SECRET')) as string)
        : null,
      singBoxSelector: normalize(getEnv('APPLE_WEB_CHECK_SING_BOX_SELECTOR')) ?? 'apple-web',
      ipCheckUrls: Array.from(
        new Set(
          [
            configuredIpCheckUrl,
            'https://ipapi.co/json/',
            'https://ipwho.is/',
            'https://api.country.is/'
          ].filter((url): url is string => Boolean(url))
        )
      ),
      fallbackGatewayRegions
    };

    return `sha256:${createHash('sha256').update(JSON.stringify(source)).digest('hex')}`;
  }

  function mockPendingOAuthState(prisma: PrismaService) {
    const findUnique = prisma.systemParameter.findUnique as jest.Mock;
    const defaultImplementation = (
      findUnique as unknown as {
        getMockImplementation?: () => ((args: { where?: { key?: string } }) => unknown) | undefined;
      }
    ).getMockImplementation?.();
    findUnique.mockImplementation(async (args: { where?: { key?: string } }) => {
      if (args.where?.key === 'platform_oauth_state_telegram_hash-state-123') {
        return {
          id: '99999999-9999-4999-8999-999999999999',
          key: 'platform_oauth_state_telegram_hash-state-123',
          value: {
            platform: 'telegram',
            stateHash: 'hash-state-123',
            redirectUri: 'https://admin.example.com/api/ops/platforms/telegram/oauth/callback',
            scopes: ['message.send'],
            status: 'pending',
            expiresAt: '2026-06-18T00:10:00.000Z'
          },
          group: 'platform_oauth_state',
          remark: 'Telegram OAuth state',
          updatedByUserId: user.id,
          createdAt: now,
          updatedAt: now
        };
      }
      return defaultImplementation ? defaultImplementation(args) : null;
    });
  }

  it('reports API process as normal', () => {
    const { service } = createService();

    const status = service.apiStatus();

    expect(status.status).toBe('normal');
    expect(status.metrics?.pid).toBe(process.pid);
  });

  it('captures health snapshot and triggers queue backlog notification', async () => {
    const { service, prisma, auditLogsService, notificationsService } = createService();

    jest.spyOn(service, 'databaseStatus').mockResolvedValue({
      name: 'PostgreSQL',
      status: 'normal',
      latencyMs: 1,
      message: 'ok',
      checkedAt: now.toISOString()
    });
    jest.spyOn(service, 'redisStatus').mockResolvedValue({
      name: 'Redis',
      status: 'normal',
      latencyMs: 1,
      message: 'ok',
      checkedAt: now.toISOString()
    });
    jest.spyOn(service, 'fileStorageStatus').mockResolvedValue({
      name: '文件存储',
      status: 'normal',
      latencyMs: 1,
      message: 'ok',
      checkedAt: now.toISOString()
    });
    jest.spyOn(service, 'diskSpace').mockResolvedValue({
      name: '磁盘空间',
      status: 'normal',
      latencyMs: 1,
      message: 'ok',
      checkedAt: now.toISOString(),
      metrics: { usagePercent: 20 }
    });
    jest.spyOn(service, 'automationWorkers').mockResolvedValue({
      name: '自动化 Worker',
      status: 'normal',
      latencyMs: null,
      message: 'ok',
      checkedAt: now.toISOString()
    });

    const result = await service.captureHealthSnapshot(user);

    expect(result.snapshot.queueStatus).toBe('warning');
    expect(prisma.systemHealthSnapshot.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          queueStatus: 'warning',
          diskUsage: expect.anything()
        })
      })
    );
    expect(prisma.queueStatusLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          queueName: 'apple_automation',
          waitingCount: 100,
          status: 'warning'
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'ops',
        action: 'ops.health_snapshot.create'
      })
    );
    expect(notificationsService.triggerEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCode: 'ops.queue.backlog',
        module: 'ops'
      })
    );
  });

  it('builds platform interface status from latest logs and authorization config', async () => {
    const { service, prisma } = createService();
    jest.spyOn(prisma.telegramConfig, 'count').mockResolvedValue(1);

    const result = await service.platformStatus('telegram');

    expect(result.platform).toBe('telegram');
    expect(result.authorizationStatus).toBe('configured');
    expect(result.requestCount).toBe(7);
    expect(result.failedRequestCount).toBe(3);
    expect(result.failureLogCount).toBe(2);
    expect(result.retryLogCount).toBe(1);
    expect(result.lastFailureAt).toEqual(now);
    expect(result.lastRetryAt).toEqual(now);
    expect(result.errorRate).toBe('0.4286');
    expect(prisma.platformSyncLog.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          platform: { in: ['telegram'] }
        })
      })
    );
    expect(prisma.platformSyncLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          platform: { in: ['telegram'] },
          createdAt: expect.objectContaining({ gte: expect.any(Date) })
        })
      })
    );
  });

  it('records reauthorization placeholder request and writes audit log', async () => {
    const { service, prisma, auditLogsService } = createService();

    const result = await service.reauthorizePlatform(
      'telegram',
      {
        reason: 'unit test'
      },
      user
    );

    expect(result.status).toBe('manual_required');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'reauthorize',
          status: 'failed',
          requestCount: 0
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'ops',
        action: 'ops.platform.reauthorize'
      })
    );
  });

  it('saves platform authorization with encrypted secrets and redacted audit data', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService();

    const result = await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        apiPingMethod: 'GET',
        apiPingUrl: 'https://open.example.com/api/ping',
        businessApiMethod: 'POST',
        businessApiUrl: 'https://open.example.com/api/orders/sync',
        businessApiSyncType: 'order_sync',
        businessApiOperations: [
          {
            code: 'delivery_push',
            name: '发货回传',
            method: 'POST',
            url: 'https://open.example.com/api/delivery/push',
            syncType: 'delivery_push',
            payloadTemplate: { order_no: '{{payload.orderId}}' },
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ],
        apiSignatureMode: 'hmac_sha256',
        apiSignatureHeader: 'x-open-signature',
        apiTimestampHeader: 'x-open-timestamp',
        apiSignaturePayloadTemplate: '{{method}}|{{pathWithQuery}}|{{timestamp}}|{{bodyHash}}',
        apiSignatureDigestEncoding: 'base64',
        appKey: 'telegram-app-key',
        appSecret: 'telegram-client-secret',
        accessToken: 'access-token-123456',
        refreshToken: 'refresh-token-654321',
        tokenExpiresAt: '2026-07-01T00:00:00.000Z',
        shopName: '通知服务账号',
        scopes: ['message.send']
      },
      user
    );

    expect(result.configured).toBe(true);
    expect(result.appKeyTail).toBe('-key');
    expect(result.accessTokenTail).toBe('3456');
    expect(result.refreshTokenTail).toBe('4321');
    expect(result.apiPingUrl).toBe('https://open.example.com/api/ping');
    expect(result.businessApiUrl).toBe('https://open.example.com/api/orders/sync');
    expect(result.businessApiMethod).toBe('POST');
    expect(result.businessApiSyncType).toBe('order_sync');
    expect(result.businessApiOperations).toEqual([
      {
        code: 'delivery_push',
        name: '发货回传',
        method: 'POST',
        url: 'https://open.example.com/api/delivery/push',
        syncType: 'delivery_push',
        idempotencyKeyTemplate: null,
        payloadTemplate: { order_no: '{{payload.orderId}}' },
        requestHeadersTemplate: null,
        responseSuccessPath: null,
        responseSuccessValues: [],
        responseFailureValues: [],
        responseCodePath: 'code',
        responseSuccessCodes: ['0'],
        responseFailureCodes: [],
        responseMessagePath: null
      }
    ]);
    expect(result.apiSignatureMode).toBe('hmac_sha256');
    expect(result.apiSignatureHeader).toBe('x-open-signature');
    expect(result.apiSignaturePayloadTemplate).toBe(
      '{{method}}|{{pathWithQuery}}|{{timestamp}}|{{bodyHash}}'
    );
    expect(result.apiSignatureDigestEncoding).toBe('base64');
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith('telegram-client-secret');
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          key: 'platform_auth_telegram',
          group: 'platform_auth',
          value: expect.objectContaining({
            appSecretEncrypted: 'encrypted:telegram-client-secret',
            accessTokenEncrypted: 'encrypted:access-token-123456',
            refreshTokenEncrypted: 'encrypted:refresh-token-654321',
            apiPingUrl: 'https://open.example.com/api/ping',
            businessApiUrl: 'https://open.example.com/api/orders/sync',
            businessApiMethod: 'POST',
            businessApiSyncType: 'order_sync',
            businessApiOperations: [
              expect.objectContaining({
                code: 'delivery_push',
                url: 'https://open.example.com/api/delivery/push',
                payloadTemplate: { order_no: '{{payload.orderId}}' },
                responseCodePath: 'code',
                responseSuccessCodes: ['0']
              })
            ],
            apiAuthMode: 'bearer',
            apiPingMethod: 'GET',
            apiSignatureMode: 'hmac_sha256',
            apiSignatureHeader: 'x-open-signature',
            apiTimestampHeader: 'x-open-timestamp',
            apiSignaturePayloadTemplate: '{{method}}|{{pathWithQuery}}|{{timestamp}}|{{bodyHash}}',
            apiSignatureDigestEncoding: 'base64'
          })
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'authorization_config',
          status: 'success',
          requestCount: 0,
          errorRate: new PrismaNamespace.Decimal(0)
        })
      })
    );
    const auditPayload = JSON.stringify((auditLogsService.create as jest.Mock).mock.calls);
    expect(auditPayload).not.toContain('telegram-client-secret');
    expect(auditPayload).not.toContain('access-token-123456');
    expect(auditPayload).not.toContain('refresh-token-654321');
  });

  it('does not treat saved authorization config as real platform API evidence', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        apiPingMethod: 'GET',
        apiPingUrl: 'https://open.vendor.test/api/ping',
        accessToken: 'access-token-123456'
      },
      user
    );
    const authorizationConfigLog = {
      id: '55555555-5555-4555-8555-555555555555',
      platform: 'telegram',
      syncType: 'authorization_config',
      status: 'success',
      requestCount: 1,
      errorRate: new PrismaNamespace.Decimal(0),
      errorMessage: null,
      startedAt: now,
      finishedAt: now,
      metadata: { action: 'authorization_config', apiPingConfigured: true },
      createdAt: now
    };
    const configOnlyCheckLog = {
      id: '55555555-5555-4555-8555-555555555556',
      platform: 'telegram',
      syncType: 'test',
      status: 'failed',
      requestCount: 0,
      errorRate: new PrismaNamespace.Decimal(0),
      errorMessage: 'Telegram 已启用配置，但平台连接检查未发送 Telegram API',
      startedAt: now,
      finishedAt: now,
      metadata: {
        action: 'telegram_config_check',
        reason: 'telegram_real_test_required',
        realTelegramApiSent: false
      },
      createdAt: now
    };
    const oauthStartLog = {
      id: '55555555-5555-4555-8555-555555555557',
      platform: 'telegram',
      syncType: 'oauth_start',
      status: 'success',
      requestCount: 1,
      errorRate: new PrismaNamespace.Decimal(0),
      errorMessage: null,
      startedAt: now,
      finishedAt: now,
      metadata: { action: 'oauth_start' },
      createdAt: now
    };
    const oauthCallbackLog = {
      id: '55555555-5555-4555-8555-555555555558',
      platform: 'telegram',
      syncType: 'oauth_callback',
      status: 'success',
      requestCount: 1,
      errorRate: new PrismaNamespace.Decimal(0),
      errorMessage: null,
      startedAt: now,
      finishedAt: now,
      metadata: { action: 'oauth_callback', tokenExchanged: true },
      createdAt: now
    };
    const oauthTokenExchangeLog = {
      id: '55555555-5555-4555-8555-555555555559',
      platform: 'telegram',
      syncType: 'oauth_token_exchange',
      status: 'success',
      requestCount: 1,
      errorRate: new PrismaNamespace.Decimal(0),
      errorMessage: null,
      startedAt: now,
      finishedAt: now,
      metadata: {
        action: 'oauth_token_exchange',
        externalRequestSent: true,
        tokenExpiresAt: '2099-01-01T00:00:00.000Z'
      },
      createdAt: now
    };
    const oauthRefreshLog = {
      id: '55555555-5555-4555-8555-555555555560',
      platform: 'telegram',
      syncType: 'oauth_token_refresh',
      status: 'success',
      requestCount: 1,
      errorRate: new PrismaNamespace.Decimal(0),
      errorMessage: null,
      startedAt: now,
      finishedAt: now,
      metadata: {
        action: 'oauth_token_refresh',
        externalRequestSent: true,
        tokenExpiresAt: '2099-01-01T00:00:00.000Z'
      },
      createdAt: now
    };
    (prisma.platformSyncLog.findMany as jest.Mock)
      .mockResolvedValueOnce([
        oauthTokenExchangeLog,
        oauthRefreshLog,
        oauthCallbackLog,
        oauthStartLog,
        configOnlyCheckLog,
        authorizationConfigLog
      ])
      .mockResolvedValueOnce([configOnlyCheckLog])
      .mockResolvedValueOnce([
        oauthTokenExchangeLog,
        oauthRefreshLog,
        oauthCallbackLog,
        oauthStartLog,
        configOnlyCheckLog,
        authorizationConfigLog
      ]);
    (prisma.$queryRaw as jest.Mock).mockRejectedValueOnce(new Error('force stats fallback'));
    jest.spyOn(prisma.telegramConfig, 'count').mockResolvedValue(1);
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('platform list must not call external API'));

    const result = await service.platformStatuses();
    const telegram = result.items.find((item) => item.platform === 'telegram');

    expect(telegram).toEqual(
      expect.objectContaining({
        status: 'warning',
        requestCount: 0,
        failedRequestCount: 0,
        tokenExpiresAt: '2099-01-01T00:00:00.000Z',
        lastSyncAt: null,
        message: expect.stringContaining('已配置真实平台 Ping URL')
      })
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports missing required platform business API operations without treating partial templates as full coverage', async () => {
    const restoreRequiredOperations = withEnv(
      'PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS',
      undefined
    );
    try {
      const { service } = createService();

      const partial = await service.savePlatformAuthorization(
        'telegram',
        {
          authMode: 'manual_token',
          apiAuthMode: 'none',
          businessApiOperations: [
            {
              code: 'delivery_push',
              name: '发货回传',
              method: 'POST',
              url: 'https://open.vendor.test/api/delivery/push',
              syncType: 'delivery_push',
              responseCodePath: 'code',
              responseSuccessCodes: ['0']
            }
          ]
        },
        user
      );

      expect(partial.businessApiRequiredOperations).toEqual([
        'order_sync',
        'delivery_push',
        'refund_query'
      ]);
      expect(partial.businessApiMissingRequiredOperations).toEqual(['order_sync', 'refund_query']);
      expect(partial.businessApiRequiredOperationCoveragePassed).toBe(false);

      const full = await service.savePlatformAuthorization(
        'telegram',
        {
          authMode: 'manual_token',
          apiAuthMode: 'none',
          businessApiOperations: [
            {
              code: 'order_sync',
              name: '订单同步',
              method: 'POST',
              url: 'https://open.vendor.test/api/orders/sync',
              syncType: 'order_sync',
              responseCodePath: 'code',
              responseSuccessCodes: ['0']
            },
            {
              code: 'delivery_push',
              name: '发货回传',
              method: 'POST',
              url: 'https://open.vendor.test/api/delivery/push',
              syncType: 'delivery_push',
              responseCodePath: 'code',
              responseSuccessCodes: ['0']
            },
            {
              code: 'refund_query',
              name: '退款查询',
              method: 'POST',
              url: 'https://open.vendor.test/api/refunds/query',
              syncType: 'refund_query',
              responseCodePath: 'code',
              responseSuccessCodes: ['0']
            }
          ]
        },
        user
      );

      expect(full.businessApiMissingRequiredOperations).toEqual([]);
      expect(full.businessApiRequiredOperationCoveragePassed).toBe(true);
    } finally {
      restoreRequiredOperations();
    }
  });

  it('uses PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS for visible platform business API coverage', async () => {
    const restoreRequiredOperations = withEnv(
      'PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS',
      'delivery_push'
    );
    try {
      const { service } = createService();

      const result = await service.savePlatformAuthorization(
        'telegram',
        {
          authMode: 'manual_token',
          apiAuthMode: 'none',
          businessApiOperations: [
            {
              code: 'delivery_push',
              name: '发货回传',
              method: 'POST',
              url: 'https://open.vendor.test/api/delivery/push',
              syncType: 'delivery_push',
              responseCodePath: 'code',
              responseSuccessCodes: ['0']
            }
          ]
        },
        user
      );

      expect(result.businessApiRequiredOperations).toEqual(['delivery_push']);
      expect(result.businessApiMissingRequiredOperations).toEqual([]);
      expect(result.businessApiRequiredOperationCoveragePassed).toBe(true);
    } finally {
      restoreRequiredOperations();
    }
  });

  it('returns business API operation evidence only from matching real success logs', async () => {
    const { service, prisma } = createService();
    const saved = await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'none',
        businessApiOperations: [
          {
            code: 'delivery_push',
            name: '发货回传',
            method: 'POST',
            url: 'https://open.vendor.test/api/delivery/push',
            syncType: 'delivery_push',
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          },
          {
            code: 'refund_query',
            name: '退款查询',
            method: 'POST',
            url: 'https://open.vendor.test/api/refunds/query',
            syncType: 'refund_query',
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    const deliveryFingerprint =
      saved.businessApiOperationEvidence.find((item) => item.operationCode === 'delivery_push')
        ?.operationConfigFingerprint ?? '';
    const refundFingerprint =
      saved.businessApiOperationEvidence.find((item) => item.operationCode === 'refund_query')
        ?.operationConfigFingerprint ?? '';
    expect(deliveryFingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(refundFingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
    (prisma.platformSyncLog.findMany as jest.Mock).mockClear();
    const successAt = new Date('2026-06-18T01:00:00.000Z');
    (prisma.platformSyncLog.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: '55555555-5555-4555-8555-000000000001',
        platform: 'telegram',
        syncType: 'delivery_push',
        status: 'success',
        requestCount: 1,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: null,
        startedAt: successAt,
        finishedAt: successAt,
        metadata: { action: 'authorization_config', operationCode: 'delivery_push' },
        createdAt: successAt
      },
      {
        id: '55555555-5555-4555-8555-000000000002',
        platform: 'telegram',
        syncType: 'delivery_push',
        status: 'success',
        requestCount: 0,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: null,
        startedAt: successAt,
        finishedAt: successAt,
        metadata: { action: 'platform_business_api', operationCode: 'delivery_push' },
        createdAt: successAt
      },
      {
        id: '55555555-5555-4555-8555-000000000003',
        platform: 'telegram',
        syncType: 'refund_query',
        status: 'success',
        requestCount: 1,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: null,
        startedAt: successAt,
        finishedAt: successAt,
        metadata: { action: 'platform_business_api', operationCode: 'delivery_push' },
        createdAt: successAt
      },
      {
        id: '55555555-5555-4555-8555-000000000004',
        platform: 'telegram',
        syncType: 'delivery_push',
        status: 'failed',
        requestCount: 1,
        errorRate: new PrismaNamespace.Decimal(1),
        errorMessage: 'platform failed',
        startedAt: successAt,
        finishedAt: successAt,
        metadata: { action: 'platform_business_api', operationCode: 'delivery_push' },
        createdAt: successAt
      },
      {
        id: '55555555-5555-4555-8555-000000000005',
        platform: 'telegram',
        syncType: 'delivery_push',
        status: 'success',
        requestCount: 1,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: null,
        startedAt: successAt,
        finishedAt: successAt,
        metadata: {
          action: 'platform_business_api',
          operationCode: 'delivery_push',
          operationConfigFingerprint: 'sha256:old-business-api-config',
          externalRequestSent: true,
          httpStatus: 200
        },
        createdAt: successAt
      },
      {
        id: '55555555-5555-4555-8555-000000000007',
        platform: 'telegram',
        syncType: 'delivery_push',
        status: 'success',
        requestCount: 1,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: null,
        startedAt: successAt,
        finishedAt: successAt,
        metadata: {
          action: 'platform_business_api',
          operationCode: 'delivery_push',
          operationConfigFingerprint: deliveryFingerprint,
          httpStatus: 200
        },
        createdAt: successAt
      },
      {
        id: '55555555-5555-4555-8555-000000000009',
        platform: 'telegram',
        syncType: 'delivery_push',
        status: 'success',
        requestCount: 1,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: null,
        startedAt: successAt,
        finishedAt: successAt,
        metadata: {
          action: 'platform_business_api',
          operationCode: 'delivery_push',
          operationConfigFingerprint: deliveryFingerprint,
          externalRequestSent: true,
          httpStatus: 500,
          latencyMs: 77,
          idempotencyKeyTail: 'er-500'
        },
        createdAt: successAt
      },
      {
        id: '55555555-5555-4555-8555-000000000008',
        platform: 'telegram',
        syncType: 'delivery_push',
        status: 'success',
        requestCount: 1,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: null,
        startedAt: successAt,
        finishedAt: successAt,
        metadata: {
          action: 'platform_business_api',
          operationCode: 'delivery_push',
          operationConfigFingerprint: deliveryFingerprint,
          externalRequestSent: true,
          httpStatus: 200,
          latencyMs: 88,
          idempotencyKeyTail: 'er-1',
          responseSuccessEvidence: {
            mode: 'configured_code_path',
            field: 'code',
            value: '0'
          }
        },
        createdAt: successAt
      }
    ]);

    const result = await service.getPlatformAuthorization('telegram');

    expect(prisma.platformSyncLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          platform: 'telegram',
          status: 'success',
          requestCount: { gt: 0 },
          syncType: { in: ['delivery_push', 'refund_query'] }
        })
      })
    );
    expect(result.businessApiOperationEvidence).toEqual([
      {
        operationCode: 'delivery_push',
        operationName: '发货回传',
        operationSource: 'operation',
        syncType: 'delivery_push',
        operationConfigFingerprint: deliveryFingerprint,
        verified: true,
        lastSuccessAt: successAt,
        logId: '55555555-5555-4555-8555-000000000008',
        httpStatus: 200,
        latencyMs: 88,
        requestCount: 1,
        idempotencyKeyTail: 'er-1',
        message: null,
        responseSuccessEvidence: {
          mode: 'configured_code_path',
          field: 'code',
          value: '0'
        }
      },
      {
        operationCode: 'refund_query',
        operationName: '退款查询',
        operationSource: 'operation',
        syncType: 'refund_query',
        operationConfigFingerprint: refundFingerprint,
        verified: false,
        lastSuccessAt: null,
        logId: null,
        httpStatus: null,
        latencyMs: null,
        requestCount: 0,
        idempotencyKeyTail: null,
        message: null,
        responseSuccessEvidence: null
      }
    ]);
  });

  it('does not mark Telegram config-only checks as successful platform API evidence', async () => {
    const { service, prisma } = createService();
    jest.spyOn(prisma.telegramConfig, 'count').mockResolvedValue(1);
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Telegram config-only check must not call HTTP'));

    const result = await service.testPlatformConnection('telegram', { syncType: 'test' }, user);

    expect(result.status).toBe('warning');
    expect(result.message).toContain('未发送 Telegram API');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'test',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('未发送 Telegram API'),
          metadata: expect.objectContaining({
            action: 'telegram_config_check',
            reason: 'telegram_real_test_required',
            telegramConfigEnabled: true,
            realTelegramApiSent: false,
            externalRequestSent: false
          })
        })
      })
    );
  });

  it('does not write automation-service warning checks as successful platform API evidence', async () => {
    const { service, prisma } = createService();
    jest.spyOn(service, 'automationWorkers').mockResolvedValue({
      name: '自动化 Worker',
      status: 'warning',
      latencyMs: null,
      message: '存在待处理或运行中的自动化任务',
      checkedAt: now.toISOString()
    });
    (prisma.platformSyncLog.create as jest.Mock).mockClear();

    const result = await service.testPlatformConnection(
      'automation-service',
      { syncType: 'test' },
      user
    );

    expect(result.status).toBe('warning');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'automation-service',
          syncType: 'test',
          status: 'failed',
          requestCount: 0,
          errorRate: new PrismaNamespace.Decimal(0),
          errorMessage: '存在待处理或运行中的自动化任务',
          metadata: expect.objectContaining({
            action: 'internal_component_check',
            component: 'automation-service',
            externalRequestSent: false,
            status: 'warning'
          })
        })
      })
    );
  });

  it('does not reuse business API evidence created before the current authorization config update', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'none',
        businessApiOperations: [
          {
            code: 'delivery_push',
            name: '发货回传',
            method: 'POST',
            url: 'https://open.vendor.test/api/delivery/push',
            syncType: 'delivery_push',
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.findMany as jest.Mock).mockClear();
    const staleSuccessAt = new Date('2026-06-17T23:59:00.000Z');
    (prisma.platformSyncLog.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: '55555555-5555-4555-8555-000000000006',
        platform: 'telegram',
        syncType: 'delivery_push',
        status: 'success',
        requestCount: 1,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: null,
        startedAt: staleSuccessAt,
        finishedAt: staleSuccessAt,
        metadata: {
          action: 'platform_business_api',
          operationCode: 'delivery_push',
          httpStatus: 200
        },
        createdAt: staleSuccessAt
      }
    ]);

    const result = await service.getPlatformAuthorization('telegram');

    expect(prisma.platformSyncLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ finishedAt: { gte: now } }, { finishedAt: null, createdAt: { gte: now } }]
        })
      })
    );
    expect(result.businessApiOperationEvidence).toEqual([
      expect.objectContaining({
        operationCode: 'delivery_push',
        verified: false,
        lastSuccessAt: null,
        logId: null
      })
    ]);
  });

  it('tests configured platform API ping with encrypted access token', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        apiPingMethod: 'GET',
        apiPingUrl: 'https://open.vendor.test/api/ping',
        accessToken: 'access-token-123456'
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({ ok: true }))
    } as unknown as Response);

    const result = await service.testPlatformConnection('telegram', { syncType: 'test' }, user);

    expect(result.status).toBe('normal');
    expect(result.message).toContain('真实平台 Ping 成功');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://open.vendor.test/api/ping',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          authorization: 'Bearer access-token-123456'
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'test',
          status: 'success',
          requestCount: 1,
          metadata: expect.objectContaining({
            action: 'platform_api_ping',
            supported: true,
            externalRequestSent: true,
            httpStatus: 200
          })
        })
      })
    );
  });

  it('blocks placeholder platform API ping URL before HTTP request', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        apiPingMethod: 'GET',
        apiPingUrl: 'https://open.example.com/api/ping',
        accessToken: 'access-token-123456'
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('placeholder API ping should not be called'));

    const result = await service.testPlatformConnection('telegram', { syncType: 'test' }, user);

    expect(result.status).toBe('warning');
    expect(result.message).toContain('示例占位 URL');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'test',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('示例占位 URL'),
          metadata: expect.objectContaining({
            externalRequestSent: false,
            reason: 'placeholder_api_ping_url'
          })
        })
      })
    );
  });

  it('signs configured platform API ping with saved app secret', async () => {
    const { service, prisma } = createService();
    jest.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-06-18T00:00:10.000Z');
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'x_api_key',
        apiPingMethod: 'POST',
        apiPingUrl: 'https://open.vendor.test/api/ping?shop=main',
        apiSignatureMode: 'hmac_sha256',
        apiSignatureHeader: 'x-open-signature',
        apiTimestampHeader: 'x-open-timestamp',
        appSecret: 'telegram-client-secret',
        accessToken: 'access-token-123456'
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({ ok: true }))
    } as unknown as Response);

    const result = await service.testPlatformConnection('telegram', { syncType: 'test' }, user);

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = request.headers as Record<string, string>;
    const body = request.body as string;
    const bodyHash = createHash('sha256').update(body).digest('hex');
    const canonical = ['POST', '/api/ping?shop=main', headers['x-open-timestamp'], bodyHash].join(
      '\n'
    );
    const expectedSignature = createHmac('sha256', 'telegram-client-secret')
      .update(canonical)
      .digest('hex');

    expect(result.status).toBe('normal');
    expect(headers['x-api-key']).toBe('access-token-123456');
    expect(headers['x-open-timestamp']).toBe('2026-06-18T00:00:10.000Z');
    expect(headers['x-open-signature']).toBe(expectedSignature);
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'test',
          status: 'success',
          metadata: expect.objectContaining({
            apiSignatureMode: 'hmac_sha256',
            apiSignatureApplied: true
          })
        })
      })
    );
  });

  it('auto-refreshes expiring OAuth token before platform API ping', async () => {
    const { service, prisma } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'oauth',
        apiAuthMode: 'bearer',
        apiPingMethod: 'GET',
        apiPingUrl: 'https://open.vendor.test/api/ping',
        appKey: 'telegram-client-id',
        appSecret: 'telegram-client-secret',
        accessToken: 'old-access-token',
        refreshToken: 'refresh-token-654321',
        tokenUrl: 'https://auth.vendor.test/oauth/token',
        tokenExpiresAt: '2026-06-18T00:30:00.000Z'
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: {
          get: jest.fn().mockReturnValue('application/json')
        },
        text: jest.fn().mockResolvedValue(
          JSON.stringify({
            access_token: 'refreshed-access-token-123456',
            expires_in: 7200,
            token_type: 'Bearer'
          })
        )
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: {
          get: jest.fn().mockReturnValue('application/json')
        },
        text: jest.fn().mockResolvedValue(JSON.stringify({ ok: true }))
      } as unknown as Response);

    const result = await service.testPlatformConnection('telegram', { syncType: 'test' }, user);

    expect(result.status).toBe('normal');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://auth.vendor.test/oauth/token');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://open.vendor.test/api/ping');
    expect((fetchMock.mock.calls[1]?.[1] as RequestInit).headers).toEqual(
      expect.objectContaining({
        authorization: 'Bearer refreshed-access-token-123456'
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_token_refresh',
          status: 'success'
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'test',
          status: 'success',
          metadata: expect.objectContaining({
            autoRefreshAttempted: true,
            autoRefreshStatus: 'refreshed'
          })
        })
      })
    );
  });

  it('calls configured platform business API with auth and real HTTP result', async () => {
    const { service, prisma, auditLogsService } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        businessApiMethod: 'POST',
        businessApiUrl: 'https://open.vendor.test/api/orders/sync',
        businessApiSyncType: 'order_sync',
        accessToken: 'access-token-123456'
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({ success: true, status: 'ok' }))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        payload: { orderId: 'order-1' },
        metadata: { source: 'spec' }
      },
      user
    );

    expect(result.status).toBe('normal');
    expect(result.syncType).toBe('order_sync');
    expect(result.message).toContain('业务 API 调用成功');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://open.vendor.test/api/orders/sync',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: 'Bearer access-token-123456',
          'content-type': 'application/json'
        }),
        body: JSON.stringify({ orderId: 'order-1' })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'order_sync',
          status: 'success',
          metadata: expect.objectContaining({
            action: 'platform_business_api',
            businessApiHost: 'open.vendor.test',
            httpStatus: 200,
            payloadKeys: ['orderId'],
            responseSuccessEvidence: {
              mode: 'standard_field',
              field: 'success',
              value: 'true'
            }
          })
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'ops',
        action: 'ops.platform.business_api.call'
      })
    );
  });

  it('does not mark platform business API success when HTTP 200 lacks success evidence', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        businessApiMethod: 'POST',
        businessApiUrl: 'https://open.vendor.test/api/orders/sync',
        businessApiSyncType: 'order_sync',
        accessToken: 'access-token-123456'
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({}))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        payload: { orderId: 'order-1' }
      },
      user
    );

    expect(result.status).toBe('error');
    expect(result.message).toContain('platform response missing business success evidence');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'order_sync',
          status: 'failed',
          errorMessage: expect.stringContaining(
            'platform response missing business success evidence'
          )
        })
      })
    );
  });

  it('does not mark platform business API success when failure status conflicts with success code', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        businessApiMethod: 'POST',
        businessApiUrl: 'https://open.vendor.test/api/orders/sync',
        businessApiSyncType: 'order_sync',
        accessToken: 'access-token-123456'
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest
        .fn()
        .mockResolvedValue(
          JSON.stringify({ status: 'fail', code: '0', message: 'platform rejected' })
        )
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        payload: { orderId: 'order-1' }
      },
      user
    );

    expect(result.status).toBe('error');
    expect(result.message).toContain('platform rejected');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'order_sync',
          status: 'failed',
          errorMessage: expect.stringContaining('platform rejected'),
          metadata: expect.objectContaining({
            externalRequestSent: true,
            httpStatus: 200
          })
        })
      })
    );
  });

  it('blocks placeholder platform business API URL before HTTP request', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        businessApiMethod: 'POST',
        businessApiUrl: 'https://open.example.com/api/orders/sync',
        businessApiSyncType: 'order_sync',
        accessToken: 'access-token-123456'
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('placeholder business API should not be called'));

    const result = await service.callPlatformBusinessApi(
      'telegram',
      { payload: { orderId: 'order-1' } },
      user
    );

    expect(result.status).toBe('warning');
    expect(result.message).toContain('示例占位 URL');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'order_sync',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('示例占位 URL'),
          metadata: expect.objectContaining({
            externalRequestSent: false,
            reason: 'placeholder_business_api_url'
          })
        })
      })
    );
  });

  it('calls named platform business API operation template', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'x_api_key',
        accessToken: 'access-token-123456',
        businessApiOperations: [
          {
            code: 'delivery_push',
            name: '发货回传',
            method: 'PUT',
            url: 'https://open.vendor.test/api/delivery/push',
            syncType: 'delivery_push',
            payloadTemplate: {
              order_no: '{{payload.orderId}}',
              tracking_no: '{{payload.trackingNo}}',
              request_from: '{{platform}}'
            },
            responseCodePath: 'code',
            responseSuccessCodes: ['0'],
            responseMessagePath: 'message'
          },
          {
            code: 'refund_query',
            name: '退款查询',
            method: 'POST',
            url: 'https://open.vendor.test/api/refunds/query',
            syncType: 'refund_query'
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({ code: '0', message: 'ok' }))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'delivery_push',
        payload: { orderId: 'order-1', trackingNo: 'track-1' }
      },
      user
    );

    expect(result.status).toBe('normal');
    expect(result.operation).toBe('delivery_push');
    expect(result.syncType).toBe('delivery_push');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://open.vendor.test/api/delivery/push',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({
          'x-api-key': 'access-token-123456',
          'content-type': 'application/json'
        }),
        body: JSON.stringify({
          order_no: 'order-1',
          tracking_no: 'track-1',
          request_from: 'telegram'
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'delivery_push',
          status: 'success',
          metadata: expect.objectContaining({
            action: 'platform_business_api',
            operationCode: 'delivery_push',
            operationSource: 'operation',
            operationConfigFingerprint: expect.stringMatching(/^sha256:[0-9a-f]{64}$/),
            businessApiMethod: 'PUT',
            payloadTemplateApplied: true,
            requestPayloadKeys: ['order_no', 'tracking_no', 'request_from']
          })
        })
      })
    );
  });

  it('sends platform business API request headers from operation template without logging values', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'none',
        appKey: 'telegram-app-key',
        accessToken: 'access-token-123456',
        shopName: 'main-shop',
        businessApiOperations: [
          {
            code: 'order_sync',
            name: '订单同步',
            method: 'POST',
            url: 'https://open.vendor.test/api/orders/sync',
            syncType: 'order_sync',
            payloadTemplate: {
              order_no: '{{payload.orderId}}'
            },
            requestHeadersTemplate: {
              'x-app-key': '{{appKey}}',
              'x-shop-name': '{{shopName}}',
              'x-access-token': '{{accessToken}}',
              'x-idempotency-key': '{{metadata.requestId}}'
            },
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({ code: '0' }))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'order_sync',
        payload: { orderId: 'order-1' },
        metadata: { requestId: 'req-1' }
      },
      user
    );

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = request.headers as Record<string, string>;
    const logPayload = JSON.stringify((prisma.platformSyncLog.create as jest.Mock).mock.calls);

    expect(result.status).toBe('normal');
    expect(headers['x-app-key']).toBe('telegram-app-key');
    expect(headers['x-shop-name']).toBe('main-shop');
    expect(headers['x-access-token']).toBe('access-token-123456');
    expect(headers['x-idempotency-key']).toBe('req-1');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'order_sync',
          status: 'success',
          metadata: expect.objectContaining({
            requestHeadersTemplateApplied: true,
            requestHeaderNames: ['x-app-key', 'x-shop-name', 'x-access-token', 'x-idempotency-key']
          })
        })
      })
    );
    expect(logPayload).not.toContain('telegram-app-key');
    expect(logPayload).not.toContain('access-token-123456');
    expect(logPayload).not.toContain('main-shop');
  });

  it('signs platform business API with custom payload template and base64 digest', async () => {
    const { service, prisma } = createService();
    jest.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-06-18T00:00:10.000Z');
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'x_api_key',
        accessToken: 'access-token-123456',
        appSecret: 'telegram-client-secret',
        apiSignatureMode: 'hmac_sha256',
        apiSignatureHeader: 'x-open-signature',
        apiTimestampHeader: 'x-open-timestamp',
        apiSignaturePayloadTemplate:
          '{{method}}|{{pathWithQuery}}|{{timestamp}}|{{body}}|{{platform}}|{{operation}}|{{syncType}}',
        apiSignatureDigestEncoding: 'base64',
        businessApiOperations: [
          {
            code: 'delivery_push',
            name: '发货回传',
            method: 'POST',
            url: 'https://open.vendor.test/api/delivery/push?shop=main',
            syncType: 'delivery_push',
            payloadTemplate: {
              order_no: '{{payload.orderId}}',
              delivery_content: '{{payload.deliveryContent}}'
            },
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({ code: '0' }))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'delivery_push',
        payload: { orderId: 'order-1', deliveryContent: 'code-1' }
      },
      user
    );

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = request.headers as Record<string, string>;
    const body = request.body as string;
    const canonical = [
      'POST',
      '/api/delivery/push?shop=main',
      headers['x-open-timestamp'],
      body,
      'telegram',
      'delivery_push',
      'delivery_push'
    ].join('|');
    const expectedSignature = createHmac('sha256', 'telegram-client-secret')
      .update(canonical)
      .digest('base64');

    expect(result.status).toBe('normal');
    expect(headers['x-api-key']).toBe('access-token-123456');
    expect(headers['x-open-timestamp']).toBe('2026-06-18T00:00:10.000Z');
    expect(headers['x-open-signature']).toBe(expectedSignature);
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'delivery_push',
          status: 'success',
          metadata: expect.objectContaining({
            apiSignatureMode: 'hmac_sha256',
            apiSignatureApplied: true,
            apiSignaturePayloadTemplateConfigured: true,
            apiSignatureDigestEncoding: 'base64'
          })
        })
      })
    );
  });

  it('sends rendered platform business API GET template as query params', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        accessToken: 'access-token-123456',
        businessApiOperations: [
          {
            code: 'order_query',
            name: '订单查询',
            method: 'GET',
            url: 'https://open.vendor.test/api/orders/query?existing=1',
            syncType: 'order_sync',
            payloadTemplate: {
              order_no: '{{payload.orderId}}',
              source: '{{metadata.source}}',
              include_details: true,
              page: 1
            },
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({ code: '0' }))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'order_query',
        payload: { orderId: 'order-1' },
        metadata: { source: 'spec' }
      },
      user
    );

    expect(result.status).toBe('normal');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://open.vendor.test/api/orders/query?existing=1&order_no=order-1&source=spec&include_details=true&page=1',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          authorization: 'Bearer access-token-123456'
        })
      })
    );
    expect(fetchMock.mock.calls[0]?.[1]).not.toHaveProperty('body');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'order_sync',
          status: 'success',
          metadata: expect.objectContaining({
            operationCode: 'order_query',
            businessApiMethod: 'GET',
            requestPayloadKeys: ['order_no', 'source', 'include_details', 'page']
          })
        })
      })
    );
  });

  it('renders platform business API URL template before external request', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'none',
        shopName: 'main-shop',
        businessApiOperations: [
          {
            code: 'delivery_detail',
            name: '发货详情',
            method: 'POST',
            url: 'https://open.vendor.test/api/orders/{{payload.orderId}}/delivery?shop={{shopName}}',
            syncType: 'delivery_push',
            payloadTemplate: {
              delivery_content: '{{payload.deliveryContent}}'
            },
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({ code: '0' }))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'delivery_detail',
        payload: { orderId: 'order-1', deliveryContent: 'code-1' }
      },
      user
    );

    expect(result.status).toBe('normal');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://open.vendor.test/api/orders/order-1/delivery?shop=main-shop',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ delivery_content: 'code-1' })
      })
    );
  });

  it('does not call platform business API when URL template variables are missing', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'none',
        businessApiOperations: [
          {
            code: 'delivery_detail',
            name: '发货详情',
            method: 'POST',
            url: 'https://open.vendor.test/api/orders/{{payload.orderId}}/delivery',
            syncType: 'delivery_push',
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('missing URL template should not call platform'));

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'delivery_detail',
        payload: {}
      },
      user
    );

    expect(result.status).toBe('warning');
    expect(result.message).toContain('URL 模板缺少必填数据');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'delivery_push',
          status: 'failed',
          requestCount: 0,
          metadata: expect.objectContaining({
            externalRequestSent: false,
            reason: 'business_api_url_template_missing_values',
            missingUrlTemplatePaths: ['payload.orderId']
          })
        })
      })
    );
  });

  it('does not call platform business API again when idempotency key already succeeded', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'none',
        businessApiOperations: [
          {
            code: 'delivery_push',
            name: '发货回传',
            method: 'POST',
            url: 'https://open.vendor.test/api/orders/{{payload.orderId}}/delivery',
            syncType: 'delivery_push',
            idempotencyKeyTemplate: 'delivery_push:{{payload.orderId}}',
            payloadTemplate: {
              delivery_content: '{{payload.deliveryContent}}'
            },
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const idempotencyKeyHash = createHash('sha256').update('delivery_push:order-1').digest('hex');
    (prisma.platformSyncLog.findFirst as jest.Mock).mockResolvedValueOnce({
      id: '55555555-5555-4555-8555-555555555555',
      platform: 'telegram',
      syncType: 'delivery_push',
      status: 'success',
      requestCount: 1,
      errorRate: new PrismaNamespace.Decimal(0),
      errorMessage: null,
      startedAt: now,
      finishedAt: now,
      metadata: {
        action: 'platform_business_api',
        operationCode: 'delivery_push',
        idempotencyKeyHash
      },
      createdAt: now
    });
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('duplicate idempotency key should not call platform'));

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'delivery_push',
        payload: { orderId: 'order-1', deliveryContent: 'code-1' }
      },
      user
    );

    expect(result.status).toBe('warning');
    expect(result.message).toContain('重复请求已拦截');
    expect(result.message).toContain('未再次请求外部平台');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          platform: 'telegram',
          syncType: 'delivery_push',
          status: 'success',
          AND: expect.arrayContaining([
            { metadata: { path: ['idempotencyKeyHash'], equals: idempotencyKeyHash } }
          ])
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'delivery_push',
          status: 'failed',
          requestCount: 0,
          metadata: expect.objectContaining({
            reason: 'business_api_idempotency_duplicate_success',
            externalRequestSent: false,
            idempotencyKeyHash,
            idempotencyKeyTail: 'er-1',
            previousSuccessLogId: '55555555-5555-4555-8555-555555555555'
          })
        })
      })
    );
    expect(JSON.stringify((prisma.platformSyncLog.create as jest.Mock).mock.calls)).not.toContain(
      'delivery_push:order-1'
    );
  });

  it('does not call platform business API when idempotency key template variables are missing', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'none',
        businessApiOperations: [
          {
            code: 'delivery_push',
            name: '发货回传',
            method: 'POST',
            url: 'https://open.vendor.test/api/delivery',
            syncType: 'delivery_push',
            idempotencyKeyTemplate: 'delivery_push:{{payload.orderId}}',
            payloadTemplate: {
              delivery_content: '{{payload.deliveryContent}}'
            },
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('missing idempotency key should not call platform'));

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'delivery_push',
        payload: { deliveryContent: 'code-1' }
      },
      user
    );

    expect(result.status).toBe('warning');
    expect(result.message).toContain('幂等键模板缺少必填数据');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'delivery_push',
          status: 'failed',
          requestCount: 0,
          metadata: expect.objectContaining({
            reason: 'business_api_idempotency_template_missing_values',
            missingIdempotencyTemplatePaths: ['payload.orderId']
          })
        })
      })
    );
  });

  it('blocks platform business API operation when template values are missing', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        accessToken: 'access-token-123456',
        businessApiOperations: [
          {
            code: 'delivery_push',
            name: '发货回传',
            method: 'POST',
            url: 'https://open.vendor.test/api/delivery/push',
            syncType: 'delivery_push',
            payloadTemplate: {
              order_no: '{{payload.orderId}}',
              code_value: '{{payload.codeValue}}'
            },
            responseCodePath: 'code',
            responseSuccessCodes: ['0']
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('business API should not be called with missing template data'));

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'delivery_push',
        payload: { orderId: 'order-1' }
      },
      user
    );

    expect(result.status).toBe('warning');
    expect(result.message).toContain('业务 API 模板缺少必填数据');
    expect(result.message).toContain('payload.codeValue');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'delivery_push',
          status: 'failed',
          errorMessage: expect.stringContaining('payload.codeValue'),
          metadata: expect.objectContaining({
            reason: 'business_api_template_missing_values',
            missingTemplatePaths: ['payload.codeValue']
          })
        })
      })
    );
  });

  it('uses operation response mapping and does not mark HTTP 200 business failure as success', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        accessToken: 'access-token-123456',
        businessApiOperations: [
          {
            code: 'refund_query',
            name: '退款查询',
            method: 'POST',
            url: 'https://open.vendor.test/api/refunds/query',
            syncType: 'refund_query',
            payloadTemplate: { refund_no: '{{payload.refundNo}}' },
            responseCodePath: 'result.code',
            responseSuccessCodes: ['0'],
            responseMessagePath: 'result.message'
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest
        .fn()
        .mockResolvedValue(JSON.stringify({ result: { code: '4001', message: 'bad refund' } }))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'refund_query',
        payload: { refundNo: 'refund-1' }
      },
      user
    );

    expect(result.status).toBe('error');
    expect(result.message).toContain('bad refund');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'refund_query',
          status: 'failed',
          errorMessage: expect.stringContaining('bad refund')
        })
      })
    );
  });

  it('does not mark nested platform business API failure status as success when mapped code is successful', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        accessToken: 'access-token-123456',
        businessApiOperations: [
          {
            code: 'refund_query',
            name: '退款查询',
            method: 'POST',
            url: 'https://open.vendor.test/api/refunds/query',
            syncType: 'refund_query',
            payloadTemplate: { refund_no: '{{payload.refundNo}}' },
            responseSuccessPath: 'result.status',
            responseCodePath: 'result.code',
            responseSuccessCodes: ['0'],
            responseMessagePath: 'result.message'
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest
        .fn()
        .mockResolvedValue(
          JSON.stringify({ result: { status: 'fail', code: '0', message: 'refund rejected' } })
        )
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'refund_query',
        payload: { refundNo: 'refund-1' }
      },
      user
    );

    expect(result.status).toBe('error');
    expect(result.message).toContain('refund rejected');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'refund_query',
          status: 'failed',
          errorMessage: expect.stringContaining('refund rejected'),
          metadata: expect.objectContaining({
            externalRequestSent: true,
            httpStatus: 200,
            responseCode: '0'
          })
        })
      })
    );
  });

  it('does not mark mapped platform business API response path as success without explicit or standard success value', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        accessToken: 'access-token-123456',
        businessApiOperations: [
          {
            code: 'order_sync',
            name: '订单同步',
            method: 'POST',
            url: 'https://open.vendor.test/api/orders/sync',
            syncType: 'order_sync',
            payloadTemplate: { order_no: '{{payload.orderId}}' },
            responseSuccessPath: 'result.status',
            responseMessagePath: 'result.message'
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest
        .fn()
        .mockResolvedValue(JSON.stringify({ result: { status: 'pending', message: 'queued' } }))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'order_sync',
        payload: { orderId: 'order-1' }
      },
      user
    );

    expect(result.status).toBe('error');
    expect(result.message).toContain('is not a standard success value');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'order_sync',
          status: 'failed',
          errorMessage: expect.stringContaining('is not a standard success value'),
          metadata: expect.objectContaining({
            externalRequestSent: true,
            httpStatus: 200,
            responseStatus: 'pending',
            responseSuccessEvidence: null
          })
        })
      })
    );
  });

  it('does not mark platform business API success when mapped response field is missing', async () => {
    const { service, prisma } = createService();
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'manual_token',
        apiAuthMode: 'bearer',
        accessToken: 'access-token-123456',
        businessApiOperations: [
          {
            code: 'order_sync',
            name: '订单同步',
            method: 'POST',
            url: 'https://open.vendor.test/api/orders/sync',
            syncType: 'order_sync',
            payloadTemplate: { order_no: '{{payload.orderId}}' },
            responseCodePath: 'code',
            responseSuccessCodes: ['0'],
            responseMessagePath: 'message'
          }
        ]
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(JSON.stringify({ message: 'ok but missing code' }))
    } as unknown as Response);

    const result = await service.callPlatformBusinessApi(
      'telegram',
      {
        operation: 'order_sync',
        payload: { orderId: 'order-1' }
      },
      user
    );

    expect(result.status).toBe('error');
    expect(result.message).toContain('platform response missing code');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'order_sync',
          status: 'failed',
          errorMessage: expect.stringContaining('platform response missing code')
        })
      })
    );
  });

  it('does not mark platform business API success when URL is not configured', async () => {
    const { service, prisma } = createService();
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('business API should not be called'));

    const result = await service.callPlatformBusinessApi(
      'telegram',
      { syncType: 'delivery_push', payload: { orderId: 'order-1' } },
      user
    );

    expect(result.status).toBe('warning');
    expect(result.message).toContain('业务 API URL 未配置');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'delivery_push',
          status: 'failed',
          errorMessage: expect.stringContaining('业务 API URL 未配置')
        })
      })
    );
  });

  it('saves Apple web gateway subscription encrypted and returns only masked URL', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService();
    const subscriptionUrl = 'https://app.example.com/?sid=197974&token=secret-token';

    const result = await service.saveAppleWebGatewaySubscription({ subscriptionUrl }, user);

    expect(result.configured).toBe(true);
    expect(result.subscriptionHost).toBe('app.example.com');
    expect(result.subscriptionUrlMasked).toBe('https://app.example.com/?sid=***&token=***');
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith(subscriptionUrl);
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          key: 'apple_web_gateway_subscription',
          group: 'apple_web_gateway',
          value: expect.objectContaining({
            subscriptionUrlEncrypted: `encrypted:${subscriptionUrl}`,
            subscriptionUrlMasked: 'https://app.example.com/?sid=***&token=***'
          })
        })
      })
    );
    const auditPayload = JSON.stringify((auditLogsService.create as jest.Mock).mock.calls);
    expect(auditPayload).not.toContain('secret-token');
    expect(auditPayload).not.toContain(subscriptionUrl);
  });

  it('syncs Apple web gateway nodes from subscription without exposing raw node secrets', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService();
    const subscriptionUrl = 'https://app.example.com/?sid=197974&token=secret-token';
    const subscriptionBody = Buffer.from(
      [
        'trojan://password@us.example.com:443#US%20Los%20Angeles',
        'vless://uuid@my.example.com:443#MY%20Kuala%20Lumpur'
      ].join('\n')
    ).toString('base64');
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      text: jest.fn().mockResolvedValue(subscriptionBody)
    } as unknown as Response);

    await service.saveAppleWebGatewaySubscription({ subscriptionUrl }, user);
    const result = await service.syncAppleWebGateways(user);

    expect(fetchMock).toHaveBeenCalledWith(
      subscriptionUrl,
      expect.objectContaining({
        headers: expect.objectContaining({
          'user-agent': 'AppleBusinessGatewaySync/1.0'
        })
      })
    );
    expect(result.nodeCount).toBe(2);
    expect(result.lastSyncStatus).toBe('success');
    expect(result.lastSyncError).toBeNull();
    expect(result.countrySummary.map((item) => item.countryCode)).toEqual(['MY', 'US']);
    expect(result.nodes.every((node) => node.status === 'available')).toBe(true);
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith(
      'trojan://password@us.example.com:443#US%20Los%20Angeles'
    );
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          key: 'apple_web_gateway_nodes',
          value: expect.objectContaining({
            items: expect.arrayContaining([
              expect.objectContaining({
                countryCode: 'US',
                rawEncrypted: 'encrypted:trojan://password@us.example.com:443#US%20Los%20Angeles'
              })
            ])
          })
        })
      })
    );
    const apiPayload = JSON.stringify(result);
    const auditPayload = JSON.stringify((auditLogsService.create as jest.Mock).mock.calls);
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ops.apple_web_gateway.nodes.sync',
        objectType: 'system_parameter',
        objectId: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        )
      })
    );
    expect(apiPayload).not.toContain('password@us.example.com');
    expect(apiPayload).not.toContain('secret-token');
    expect(auditPayload).not.toContain('password@us.example.com');
    expect(auditPayload).not.toContain('secret-token');
    fetchMock.mockRestore();
  });

  it('persists Apple web gateway sync failure so the admin can show current status', async () => {
    const { service, prisma } = createService();
    const subscriptionUrl = 'https://app.example.com/?sid=197974&token=secret-token';
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('subscription endpoint timeout'));

    await service.saveAppleWebGatewaySubscription({ subscriptionUrl }, user);

    await expect(service.syncAppleWebGateways(user)).rejects.toThrow(
      'Apple web gateway subscription sync failed'
    );

    const status = await service.getAppleWebGateways();
    expect(status.configured).toBe(true);
    expect(status.subscriptionUrlMasked).toBe('https://app.example.com/?sid=***&token=***');
    expect(status.lastSyncStatus).toBe('failed');
    expect(status.lastSyncError).toBe('Apple web gateway subscription sync failed');
    expect(status.lastSyncError).not.toContain('secret-token');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'apple-web-gateway',
          syncType: 'node_subscription_sync',
          status: 'failed',
          errorMessage: 'Apple web gateway subscription sync failed'
        })
      })
    );
    fetchMock.mockRestore();
  });

  it('reports Apple web runtime diagnostics without exposing runtime secrets', async () => {
    const { service } = createService();
    const restoreProxy = withEnv(
      'APPLE_WEB_CHECK_PROXY_SERVER',
      'socks5://proxy-user:proxy-pass@127.0.0.1:2080'
    );
    const restoreApiUrl = withEnv(
      'APPLE_WEB_CHECK_SING_BOX_API_URL',
      'http://api-user:api-pass@127.0.0.1:9090/?token=sing-box-token'
    );
    const restoreSecret = withEnv('APPLE_WEB_CHECK_SING_BOX_API_SECRET', 'sing-box-secret');
    const restoreRegions = withEnv('APPLE_WEB_CHECK_GATEWAY_REGIONS', 'US,MY');
    const restoreWorker = withEnv('APPLE_WEB_CHECK_WORKER_ENABLED', 'true');
    const restoreDedicatedWorker = withEnv('APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED', undefined);
    const restoreProcessRole = withEnv('APPLE_WEB_CHECK_PROCESS_ROLE', undefined);
    const restoreReleaseMode = withEnv('FIRST_RELEASE_MODE', 'semi_auto');
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200
    } as Response);

    try {
      const result = await service.appleWebRuntimeDiagnostics();
      const payload = JSON.stringify(result);

      expect(result.workerEnabled).toBe(true);
      expect(result.workerConsumerConfigured).toBe(true);
      expect(result.currentProcessConsumesTasks).toBe(true);
      expect(result.dedicatedWorkerEnabled).toBe(false);
      expect(result.processRole).toBe('api');
      expect(result.checks.map((item) => item.key)).toEqual(
        expect.arrayContaining([
          'worker_enabled',
          'release_mode',
          'playwright_package',
          'playwright_chromium',
          'gateway_nodes',
          'proxy_or_sidecar',
          'session_dir',
          'production_verification'
        ])
      );
      const productionCheck = result.checks.find((item) => item.key === 'production_verification');
      const releaseModeCheck = result.checks.find((item) => item.key === 'release_mode');
      expect(result.config.releaseMode).toBe('semi_auto');
      expect(releaseModeCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('不能宣称 unattended full automation')
        })
      );
      expect(productionCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('尚未发现')
        })
      );
      expect(result.config.productionVerification.verified).toBe(false);
      expect(result.metrics?.productionVerified).toBe(false);
      expect(result.config.proxyConfigured).toBe(true);
      expect(result.config.proxyServerMasked).toContain('***');
      expect(result.config.singBoxApiConfigured).toBe(true);
      expect(result.config.singBoxApiUrlMasked).toContain('***');
      expect(result.config.singBoxApiSecretConfigured).toBe(true);
      expect(result.config.singBoxApiReachable).toBe(true);
      expect(result.config.singBoxApiHttpStatus).toBe(200);
      expect(result.config.singBoxApiProbeMessage).toContain('selector=apple-web');
      expect(result.config.sessionDir).toBeTruthy();
      expect(typeof result.config.sessionDirExists).toBe('boolean');
      expect(typeof result.config.sessionDirWritable).toBe('boolean');
      expect(result.config.fallbackGatewayRegions).toEqual(['MY', 'US']);
      expect(fetchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          pathname: '/proxies/apple-web'
        }),
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            authorization: 'Bearer sing-box-secret'
          })
        })
      );
      expect(payload).not.toContain('proxy-pass');
      expect(payload).not.toContain('api-pass');
      expect(payload).not.toContain('sing-box-token');
      expect(payload).not.toContain('sing-box-secret');
    } finally {
      restoreProxy();
      restoreApiUrl();
      restoreSecret();
      restoreRegions();
      restoreWorker();
      restoreDedicatedWorker();
      restoreProcessRole();
      restoreReleaseMode();
      fetchMock.mockRestore();
    }
  });

  it('does not let a proxy mask an unreachable configured sing-box API URL', async () => {
    const { service } = createService();
    const restoreProxy = withEnv(
      'APPLE_WEB_CHECK_PROXY_SERVER',
      'socks5://proxy-user:proxy-pass@127.0.0.1:2080'
    );
    const restoreApiUrl = withEnv(
      'APPLE_WEB_CHECK_SING_BOX_API_URL',
      'http://api-user:api-pass@127.0.0.1:9090/?token=sing-box-token'
    );
    const restoreSecret = withEnv('APPLE_WEB_CHECK_SING_BOX_API_SECRET', 'sing-box-secret');
    const restoreRegions = withEnv('APPLE_WEB_CHECK_GATEWAY_REGIONS', 'US');
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('sidecar down'));

    try {
      const result = await service.appleWebRuntimeDiagnostics();
      const proxyCheck = result.checks.find((item) => item.key === 'proxy_or_sidecar');
      const payload = JSON.stringify(result);

      expect(result.config.proxyConfigured).toBe(true);
      expect(result.config.singBoxApiConfigured).toBe(true);
      expect(result.config.singBoxApiReachable).toBe(false);
      expect(result.config.singBoxApiHttpStatus).toBeNull();
      expect(proxyCheck).toEqual(
        expect.objectContaining({
          status: 'error',
          message: expect.stringContaining('不可访问')
        })
      );
      expect(proxyCheck?.nextActions).toEqual(
        expect.arrayContaining([
          expect.stringContaining('sidecar 已启动'),
          expect.stringContaining('APPLE_WEB_CHECK_SING_BOX_SELECTOR')
        ])
      );
      expect(payload).not.toContain('api-pass');
      expect(payload).not.toContain('sing-box-token');
      expect(payload).not.toContain('sing-box-secret');
    } finally {
      restoreProxy();
      restoreApiUrl();
      restoreSecret();
      restoreRegions();
      fetchMock.mockRestore();
    }
  });

  it('does not treat a sing-box config file alone as a managed Apple exit', async () => {
    const { service } = createService();
    const runtimeDir = mkdtempSync(join(tmpdir(), 'apple-web-runtime-'));
    const singBoxConfigPath = join(runtimeDir, 'sing-box.json');
    writeFileSync(singBoxConfigPath, '{}');

    const restoreProxy = withEnv('APPLE_WEB_CHECK_PROXY_SERVER', undefined);
    const restoreApiUrl = withEnv('APPLE_WEB_CHECK_SING_BOX_API_URL', undefined);
    const restoreConfigPath = withEnv('APPLE_WEB_SING_BOX_CONFIG_PATH', singBoxConfigPath);
    const restoreRegions = withEnv('APPLE_WEB_CHECK_GATEWAY_REGIONS', 'US');

    try {
      const result = await service.appleWebRuntimeDiagnostics();
      const proxyCheck = result.checks.find((item) => item.key === 'proxy_or_sidecar');

      expect(result.config.singBoxConfigExists).toBe(true);
      expect(result.config.proxyConfigured).toBe(false);
      expect(result.config.singBoxApiConfigured).toBe(false);
      expect(proxyCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('不能当成 full_auto 可控出口')
        })
      );
    } finally {
      restoreProxy();
      restoreApiUrl();
      restoreConfigPath();
      restoreRegions();
      rmSync(runtimeDir, { recursive: true, force: true });
    }
  });

  it('reports Apple web runtime production verification only from real worker page evidence', async () => {
    const { service, prisma } = createService();
    const restoreWorker = withEnv('APPLE_WEB_CHECK_WORKER_ENABLED', 'true');
    const restoreAdapterVersion = withEnv('APPLE_WEB_CHECK_ADAPTER_VERSION', undefined);
    const restoreHeadless = withEnv('APPLE_WEB_CHECK_HEADLESS', undefined);
    const restoreTimeout = withEnv('APPLE_WEB_CHECK_TIMEOUT_MS', undefined);
    const restoreSessionDir = withEnv('APPLE_WEB_CHECK_SESSION_DIR', undefined);
    const restoreProxy = withEnv('APPLE_WEB_CHECK_PROXY_SERVER', undefined);
    const restoreApiUrl = withEnv('APPLE_WEB_CHECK_SING_BOX_API_URL', undefined);
    const restoreApiSecret = withEnv('APPLE_WEB_CHECK_SING_BOX_API_SECRET', undefined);
    const restoreSelector = withEnv('APPLE_WEB_CHECK_SING_BOX_SELECTOR', undefined);
    const restoreIpCheck = withEnv('APPLE_WEB_CHECK_IP_CHECK_URL', undefined);
    const restoreRegions = withEnv('APPLE_WEB_CHECK_GATEWAY_REGIONS', undefined);
    const currentFingerprint = appleWebWorkerConfigFingerprint();

    (prisma.automationTask.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        resultPayload: {
          source: 'apple_web_worker_required',
          resultStatus: 'normal'
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        resultPayload: {
          source: 'apple_web_worker',
          workerStatus: 'success',
          workerConfigFingerprint: 'sha256:old-web-worker-config',
          resultStatus: 'normal',
          checkedAt: '2026-06-18T00:00:00.000Z',
          applePageEvidence: {
            url: 'https://account.apple.com/account/manage',
            title: 'Apple Account',
            summary: 'old worker config page loaded'
          }
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        resultPayload: {
          source: 'apple_web_worker',
          workerStatus: 'success',
          workerConfigFingerprint: currentFingerprint,
          resultStatus: 'normal',
          checkedAt: '2026-06-18T00:00:00.000Z',
          applePageEvidence: {
            url: 'https://account.apple.com/account/manage',
            title: 'Apple Account',
            summary: 'Apple Account page loaded'
          }
        },
        finishedAt: now,
        updatedAt: now
      }
    ]);

    try {
      const result = await service.appleWebRuntimeDiagnostics();
      const productionCheck = result.checks.find((item) => item.key === 'production_verification');

      expect(productionCheck).toEqual(
        expect.objectContaining({
          status: 'normal',
          message: expect.stringContaining('Apple Account page loaded')
        })
      );
      expect(result.config.productionVerification).toEqual({
        verified: true,
        taskId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        resultStatus: 'normal',
        checkedAt: '2026-06-18T00:00:00.000Z',
        finishedAt: now.toISOString(),
        evidenceSummary: 'Apple Account page loaded',
        evidenceRequiredAfter: null,
        workerConfigFingerprint: currentFingerprint,
        evidenceRequiredFingerprint: currentFingerprint
      });
      expect(result.config.workerConfigFingerprint).toBe(currentFingerprint);
      expect(result.metrics?.productionVerified).toBe(true);
      expect(result.metrics?.productionVerificationWorkerConfigFingerprint).toBe(
        currentFingerprint
      );
    } finally {
      restoreWorker();
      restoreAdapterVersion();
      restoreHeadless();
      restoreTimeout();
      restoreSessionDir();
      restoreProxy();
      restoreApiUrl();
      restoreApiSecret();
      restoreSelector();
      restoreIpCheck();
      restoreRegions();
    }
  });

  it('does not reuse Apple web production evidence before the current gateway config update', async () => {
    const { service, prisma } = createService();
    await service.saveAppleWebGatewaySubscription(
      { subscriptionUrl: 'https://gateway.vendor.test/subscription?token=secret-token' },
      user
    );
    (prisma.automationTask.findMany as jest.Mock).mockClear();
    (prisma.automationTask.findMany as jest.Mock).mockResolvedValueOnce([]);

    const result = await service.appleWebRuntimeDiagnostics();
    const productionCheck = result.checks.find((item) => item.key === 'production_verification');

    expect(prisma.automationTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          taskType: 'check_status',
          status: 'success',
          OR: expect.arrayContaining([
            { finishedAt: { gte: now } },
            { finishedAt: null, updatedAt: { gte: now } }
          ])
        })
      })
    );
    expect(result.config.productionVerification).toEqual({
      verified: false,
      taskId: null,
      resultStatus: null,
      checkedAt: null,
      finishedAt: null,
      evidenceSummary: null,
      evidenceRequiredAfter: now.toISOString(),
      workerConfigFingerprint: null,
      evidenceRequiredFingerprint: result.config.workerConfigFingerprint
    });
    expect(productionCheck).toEqual(
      expect.objectContaining({
        status: 'warning',
        message: expect.stringContaining('当前 Apple 节点配置之后')
      })
    );
  });

  it('reports Apple web runtime as dedicated-worker mode when the API process does not consume tasks', async () => {
    const { service } = createService();
    const restoreWorker = withEnv('APPLE_WEB_CHECK_WORKER_ENABLED', 'false');
    const restoreDedicatedWorker = withEnv('APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED', 'true');
    const restoreProcessRole = withEnv('APPLE_WEB_CHECK_PROCESS_ROLE', 'api');

    try {
      const result = await service.appleWebRuntimeDiagnostics();
      const workerCheck = result.checks.find((item) => item.key === 'worker_enabled');
      const productionCheck = result.checks.find((item) => item.key === 'production_verification');

      expect(result.workerEnabled).toBe(false);
      expect(result.dedicatedWorkerEnabled).toBe(true);
      expect(result.currentProcessConsumesTasks).toBe(false);
      expect(result.workerConsumerConfigured).toBe(true);
      expect(result.processRole).toBe('api');
      expect(result.config.workerConsumerConfigured).toBe(true);
      expect(result.config.dedicatedWorkerEnabled).toBe(true);
      expect(workerCheck).toEqual(
        expect.objectContaining({
          status: 'normal',
          message: expect.stringContaining('专用 Apple Web Worker 消费')
        })
      );
      expect(productionCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('尚未发现当前 Worker 配置指纹')
        })
      );
      expect(result.message).not.toContain('已关闭');
    } finally {
      restoreWorker();
      restoreDedicatedWorker();
      restoreProcessRole();
    }
  });

  it('reports Apple web runtime error when dedicated worker role does not consume tasks', async () => {
    const { service, prisma } = createService();
    const restoreWorker = withEnv('APPLE_WEB_CHECK_WORKER_ENABLED', 'false');
    const restoreDedicatedWorker = withEnv('APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED', 'true');
    const restoreProcessRole = withEnv('APPLE_WEB_CHECK_PROCESS_ROLE', 'dedicated_worker');

    try {
      const result = await service.appleWebRuntimeDiagnostics();
      const workerCheck = result.checks.find((item) => item.key === 'worker_enabled');
      const productionCheck = result.checks.find((item) => item.key === 'production_verification');

      expect(result.workerEnabled).toBe(false);
      expect(result.dedicatedWorkerEnabled).toBe(true);
      expect(result.currentProcessConsumesTasks).toBe(false);
      expect(result.workerConsumerConfigured).toBe(false);
      expect(result.processRole).toBe('dedicated_worker');
      expect(result.config.productionVerification.evidenceRequiredFingerprint).toBeNull();
      expect(prisma.automationTask.findMany).not.toHaveBeenCalled();
      expect(workerCheck).toEqual(
        expect.objectContaining({
          status: 'error',
          message: expect.stringContaining(
            'APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker requires APPLE_WEB_CHECK_WORKER_ENABLED=true'
          )
        })
      );
      expect(productionCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('消费声明存在冲突')
        })
      );
      expect(result.message).toContain('配置异常');
    } finally {
      restoreWorker();
      restoreDedicatedWorker();
      restoreProcessRole();
    }
  });

  it('reports Apple web runtime as manual when no worker consumer is declared', async () => {
    const { service } = createService();
    const restoreWorker = withEnv('APPLE_WEB_CHECK_WORKER_ENABLED', 'false');
    const restoreDedicatedWorker = withEnv('APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED', undefined);
    const restoreProcessRole = withEnv('APPLE_WEB_CHECK_PROCESS_ROLE', undefined);

    try {
      const result = await service.appleWebRuntimeDiagnostics();
      const workerCheck = result.checks.find((item) => item.key === 'worker_enabled');

      expect(result.workerEnabled).toBe(false);
      expect(result.workerConsumerConfigured).toBe(false);
      expect(workerCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('未声明任何 Apple 官网检查任务消费者')
        })
      );
      expect(result.message).toContain('不会伪造官网检测成功');
    } finally {
      restoreWorker();
      restoreDedicatedWorker();
      restoreProcessRole();
    }
  });

  it('runs full automation readiness as a fixed read-only gate and redacts output tails', async () => {
    const { service, auditLogsService } = createService();
    const runner = jest
      .spyOn(
        service as unknown as {
          executeFullAutomationReadinessCommand: (
            command: string,
            args: string[],
            cwd: string,
            timeoutMs: number
          ) => Promise<{ stdout: string; stderr: string }>;
        },
        'executeFullAutomationReadinessCommand'
      )
      .mockRejectedValue(
        Object.assign(new Error('Command exited 1'), {
          code: 1,
          stdout: JSON.stringify({
            ok: false,
            status: 'error',
            outputTail:
              'Full automation readiness\nFailed sections and next actions\n- Release Mode: set full_auto\ndatabase unavailable at postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token',
            failedSections: [{ title: 'Release Mode', nextAction: 'set full_auto' }],
            nextActions: [
              'set full_auto',
              'Run npm run automation:smoke-inputs:plan, fill token=secret-token',
              'Run npm run automation:evidence-status:strict from postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token'
            ],
            repairSteps: [
              {
                status: 'FIX',
                title: 'production database connectivity',
                action: 'run prod:db:diagnose from the production server'
              },
              {
                status: 'RUN',
                title: 'Apple status real smoke rehearsal',
                action: 'run apple-status:real-smoke with a disposable test account'
              }
            ],
            automationEvidenceChecks: [
              {
                key: 'database',
                status: 'error',
                message:
                  'database unavailable at postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token',
                nextActions: [
                  'rerun from postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token'
                ]
              },
              {
                key: 'platform_oauth_refresh',
                status: 'warning',
                message: '0/1 个当前平台 OAuth refresh 配置有真实成功日志'
              }
            ],
            productionDatabaseChecks: [
              {
                key: 'database_url',
                label: 'DATABASE_URL',
                status: 'normal',
                message:
                  'target postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token',
                nextActions: [
                  'rerun from postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token'
                ]
              },
              {
                key: 'dns_lookup',
                label: 'DNS 解析',
                status: 'error',
                message: 'ENOTFOUND db.example.com',
                nextActions: ['check DNS from postgresql://prod_user:prod_password@db.example.com']
              }
            ],
            smokeInputChecks: [
              {
                key: 'apple_status_real',
                label: 'Apple 官网状态真实登录 smoke',
                status: 'error',
                path: '/secure/apple-status-smoke.json?token=secret-token',
                message: 'input file not found; copy real values with token=secret-token',
                nextActions: ['fill /secure/apple-status-smoke.json?token=secret-token']
              }
            ],
            smokeInputFillPlan: [
              {
                key: 'apple_status_real',
                label: 'Apple 官网状态真实登录 smoke',
                status: 'needs_real_values',
                path: '/secure/apple-status-smoke.json?token=secret-token',
                pathArg: '--apple-status-real-input',
                envKey: 'APPLE_STATUS_REAL_SMOKE_INPUT',
                smokeCommand:
                  "npm run apple-status:real-smoke -- --input '/secure/apple-status-smoke.json?token=secret-token'",
                placeholderPaths: ['$.appleAccount.appleId', '$.appleAccount.password'],
                missingRequiredPaths: [],
                fullAutoWarnings: ['fill token=secret-token in secure env only'],
                guidance: 'do not print token=secret-token'
              }
            ]
          }),
          stderr:
            'database unavailable at postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token'
        })
      );

    const result = await service.runFullAutomationReadiness();

    expect(result.ok).toBe(false);
    expect(result.status).toBe('error');
    expect(result.exitCode).toBe(1);
    expect(result.args).toEqual(['scripts/full-automation-readiness.mjs', '--json']);
    expect(result.outputTail).toContain('Failed sections and next actions');
    expect(result.outputTail).toContain('postgresql://prod_user:***@db.example.com');
    expect(result.outputTail).toContain('token=***');
    expect(result.outputTail).not.toContain('prod_password');
    expect(result.outputTail).not.toContain('secret-token');
    expect(result.automationEvidenceChecks).toEqual([
      {
        key: 'database',
        status: 'error',
        message:
          'database unavailable at postgresql://prod_user:***@db.example.com:5432/app?token=***',
        nextActions: ['rerun from postgresql://prod_user:***@db.example.com:5432/app?token=***']
      },
      {
        key: 'platform_oauth_refresh',
        status: 'warning',
        message: '0/1 个当前平台 OAuth refresh 配置有真实成功日志',
        nextActions: []
      }
    ]);
    expect(result.productionDatabaseChecks).toEqual([
      {
        key: 'database_url',
        label: 'DATABASE_URL',
        status: 'normal',
        message: 'target postgresql://prod_user:***@db.example.com:5432/app?token=***',
        nextActions: ['rerun from postgresql://prod_user:***@db.example.com:5432/app?token=***']
      },
      {
        key: 'dns_lookup',
        label: 'DNS 解析',
        status: 'error',
        message: 'ENOTFOUND db.example.com',
        nextActions: ['check DNS from postgresql://prod_user:***@db.example.com']
      }
    ]);
    expect(result.smokeInputChecks).toEqual([
      {
        key: 'apple_status_real',
        label: 'Apple 官网状态真实登录 smoke',
        status: 'error',
        path: '/secure/apple-status-smoke.json?token=***',
        message: 'input file not found; copy real values with token=***',
        nextActions: ['fill /secure/apple-status-smoke.json?token=***']
      }
    ]);
    expect(result.smokeInputFillPlan).toEqual([
      {
        key: 'apple_status_real',
        label: 'Apple 官网状态真实登录 smoke',
        status: 'needs_real_values',
        path: '/secure/apple-status-smoke.json?token=***',
        pathArg: '--apple-status-real-input',
        envKey: 'APPLE_STATUS_REAL_SMOKE_INPUT',
        smokeCommand:
          "npm run apple-status:real-smoke -- --input '/secure/apple-status-smoke.json?token=***'",
        placeholderPaths: ['$.appleAccount.appleId', '$.appleAccount.password'],
        missingRequiredPaths: [],
        fullAutoWarnings: ['fill token=*** in secure env only'],
        guidance: 'do not print token=***'
      }
    ]);
    expect(result.nextActions).toEqual([
      'set full_auto',
      'Run npm run automation:smoke-inputs:plan, fill token=***',
      'Run npm run automation:evidence-status:strict from postgresql://prod_user:***@db.example.com:5432/app?token=***'
    ]);
    expect(result.failedSections).toEqual([{ title: 'Release Mode', nextAction: 'set full_auto' }]);
    expect(result.repairSteps).toEqual([
      {
        status: 'FIX',
        title: 'production database connectivity',
        action: 'run prod:db:diagnose from the production server'
      },
      {
        status: 'RUN',
        title: 'Apple status real smoke rehearsal',
        action: 'run apple-status:real-smoke with a disposable test account'
      }
    ]);
    expect(runner).toHaveBeenCalledWith(
      process.execPath,
      [expect.stringContaining('scripts/full-automation-readiness.mjs'), '--json'],
      expect.any(String),
      expect.any(Number)
    );
    expect(auditLogsService.create).not.toHaveBeenCalled();
  });

  it('runs release blockers through a fixed read-only JSON report and redacts output', async () => {
    const { service, auditLogsService } = createService();
    const runner = jest
      .spyOn(
        service as unknown as {
          executeReleaseBlockersCommand: (
            command: string,
            args: string[],
            cwd: string,
            timeoutMs: number
          ) => Promise<{ stdout: string; stderr: string }>;
        },
        'executeReleaseBlockersCommand'
      )
      .mockResolvedValue({
        stdout: JSON.stringify({
          ok: false,
          status: 'blocked',
          generatedAt: '2026-07-01T18:00:00.000Z',
          command: 'npm run release:blockers',
          mode: 'read_only',
          releaseMode: 'semi_auto',
          telegramDeferred: true,
          envPrecedence: 'inherited process env > .env.production > .env',
          envFiles: [
            {
              path: '.env.production?token=secret-token',
              exists: true,
              keyCount: 70,
              appliedCount: 69,
              preservedInheritedCount: 1
            }
          ],
          counts: {
            blockers: 1,
            deferred: 1,
            evidenceWarnings: 1
          },
          blockers: [
            {
              title: 'Production database evidence',
              owner: '技术',
              status:
                'Database unavailable at postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token',
              action:
                'Run npm run prod:db:diagnose from postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token',
              verify: 'npm run prod:db:diagnose && npm run release:blockers',
              evidence:
                'release:blockers can read production data with token=secret-token only from CI'
            }
          ],
          deferredItems: [
            {
              title: 'Full automation evidence',
              owner: '技术 / 运营',
              status: 'Deferred for semi-auto release; token=secret-token',
              action: 'Run npm run automation:evidence-status:strict',
              verify: 'npm run automation:evidence-status:strict',
              evidence: 'strict evidence gate'
            }
          ],
          evidenceWarnings: [
            {
              title: 'Production database evidence unavailable',
              status: 'Database was not reachable; token=secret-token',
              action: 'Run npm run prod:db:diagnose',
              verify: 'npm run prod:db:diagnose'
            }
          ],
          nextActions: [
            'Run npm run prod:db:diagnose from postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token',
            'After every blocking item is resolved, rerun npm run release:blockers and npm run release:ready.'
          ],
          repairSteps: [
            {
              status: 'FIX',
              title: 'production database evidence',
              action:
                'run npm run prod:db:diagnose from postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token'
            }
          ],
          checks: {
            database: {
              ok: false,
              details: [
                'postgresql://prod_user:prod_password@db.example.com:5432/app?token=secret-token'
              ]
            }
          },
          finalGate: 'npm run release:ready',
          message: 'Release blockers reported; token=secret-token'
        }),
        stderr: 'stderr token=secret-token'
      });

    const result = await service.runReleaseBlockers();

    expect(result.ok).toBe(false);
    expect(result.status).toBe('error');
    expect(result.reportStatus).toBe('blocked');
    expect(result.args).toEqual(['scripts/release-blockers.mjs', '--json']);
    expect(result.releaseMode).toBe('semi_auto');
    expect(result.telegramDeferred).toBe(true);
    expect(result.counts).toEqual({ blockers: 1, deferred: 1, evidenceWarnings: 1 });
    expect(result.envFiles).toEqual([
      {
        path: '.env.production?token=***',
        exists: true,
        keyCount: 70,
        appliedCount: 69,
        preservedInheritedCount: 1
      }
    ]);
    expect(result.blockers[0].status).toContain(
      'postgresql://prod_user:***@db.example.com:5432/app?token=***'
    );
    expect(result.blockers[0].evidence).toContain('token=***');
    expect(result.deferredItems[0].status).toContain('token=***');
    expect(result.evidenceWarnings[0].status).toContain('token=***');
    expect(result.nextActions[0]).toContain(
      'postgresql://prod_user:***@db.example.com:5432/app?token=***'
    );
    expect(result.repairSteps[0].action).toContain(
      'postgresql://prod_user:***@db.example.com:5432/app?token=***'
    );
    expect(JSON.stringify(result.checks)).toContain(
      'postgresql://prod_user:***@db.example.com:5432/app?token=***'
    );
    expect(result.message).toBe('Release blockers reported; token=***');
    expect(result.outputTail).not.toContain('prod_password');
    expect(result.outputTail).not.toContain('secret-token');
    expect(result.stderrTail).not.toContain('secret-token');
    expect(runner).toHaveBeenCalledWith(
      process.execPath,
      [expect.stringContaining('scripts/release-blockers.mjs'), '--json'],
      expect.any(String),
      expect.any(Number)
    );
    expect(auditLogsService.create).not.toHaveBeenCalled();
  });

  it('initializes smoke input templates through a fixed safe script without claiming smoke readiness', async () => {
    const { service, auditLogsService } = createService();
    const runner = jest
      .spyOn(
        service as unknown as {
          executeFullAutomationSmokeInputsInitCommand: (
            command: string,
            args: string[],
            cwd: string,
            timeoutMs: number
          ) => Promise<{ stdout: string; stderr: string }>;
        },
        'executeFullAutomationSmokeInputsInitCommand'
      )
      .mockResolvedValue({
        stdout: JSON.stringify({
          ok: true,
          dryRun: false,
          overwrite: false,
          defaultTargetDir: '/secure?token=secret-token',
          envPrecedence: 'inherited process env > .env.production > .env',
          envFiles: [
            {
              path: '.env.production?token=secret-token',
              exists: true,
              keyCount: 61,
              appliedCount: 60,
              preservedInheritedCount: 1
            }
          ],
          validForSmoke: false,
          results: [
            {
              key: 'apple_status_real',
              label: 'Apple official status real smoke',
              pathArg: '--apple-status-real-input',
              envKey: 'APPLE_STATUS_REAL_SMOKE_INPUT',
              sourcePath: '/repo/scripts/fixtures/apple-status-smoke.example.json',
              targetPath: '/secure/apple-status-smoke.json?token=secret-token',
              status: 'created',
              message: 'created placeholder template only; token=secret-token',
              warnings: ['chmod warning token=secret-token']
            },
            {
              key: 'platform_business_api',
              label: 'Platform business API full coverage smoke',
              pathArg: '--platform-business-api-input',
              envKey: 'PLATFORM_BUSINESS_API_SMOKE_INPUT',
              sourcePath: '/repo/scripts/fixtures/platform-business-api-smoke.example.json',
              targetPath: '/secure/platform-business-api-smoke.json',
              status: 'skipped',
              message: 'skipped existing input',
              warnings: []
            }
          ],
          nextActions: [
            'Edit /secure/apple-status-smoke.json?token=secret-token with real values',
            'Run npm run automation:smoke-inputs-check before real smoke'
          ]
        }),
        stderr: ''
      });

    const result = await service.initializeFullAutomationSmokeInputs(user);

    expect(result.ok).toBe(true);
    expect(result.status).toBe('warning');
    expect(result.validForSmoke).toBe(false);
    expect(result.args).toEqual(['scripts/full-automation-smoke-inputs-init.mjs', '--json']);
    expect(result.defaultTargetDir).toBe('/secure?token=***');
    expect(result.envPrecedence).toBe('inherited process env > .env.production > .env');
    expect(result.envFiles).toEqual([
      {
        path: '.env.production?token=***',
        exists: true,
        keyCount: 61,
        appliedCount: 60,
        preservedInheritedCount: 1
      }
    ]);
    expect(result.results).toEqual([
      {
        key: 'apple_status_real',
        label: 'Apple official status real smoke',
        pathArg: '--apple-status-real-input',
        envKey: 'APPLE_STATUS_REAL_SMOKE_INPUT',
        sourcePath: '/repo/scripts/fixtures/apple-status-smoke.example.json',
        targetPath: '/secure/apple-status-smoke.json?token=***',
        status: 'created',
        message: 'created placeholder template only; token=***',
        warnings: ['chmod warning token=***']
      },
      {
        key: 'platform_business_api',
        label: 'Platform business API full coverage smoke',
        pathArg: '--platform-business-api-input',
        envKey: 'PLATFORM_BUSINESS_API_SMOKE_INPUT',
        sourcePath: '/repo/scripts/fixtures/platform-business-api-smoke.example.json',
        targetPath: '/secure/platform-business-api-smoke.json',
        status: 'skipped',
        message: 'skipped existing input',
        warnings: []
      }
    ]);
    expect(result.nextActions).toEqual([
      'Edit /secure/apple-status-smoke.json?token=*** with real values',
      'Run npm run automation:smoke-inputs-check before real smoke'
    ]);
    expect(result.outputTail).not.toContain('secret-token');
    expect(result.message).toContain('real values are still required');
    expect(runner).toHaveBeenCalledWith(
      process.execPath,
      [expect.stringContaining('scripts/full-automation-smoke-inputs-init.mjs'), '--json'],
      expect.any(String),
      expect.any(Number)
    );
    expect(auditLogsService.create).toHaveBeenCalledWith({
      userId: user.id,
      module: 'ops',
      action: 'ops.automation.smoke_inputs.init',
      objectType: 'full_automation_smoke_inputs',
      objectId: '/secure?token=***',
      afterData: {
        ok: true,
        status: 'warning',
        validForSmoke: false,
        defaultTargetDir: '/secure?token=***',
        envPrecedence: 'inherited process env > .env.production > .env',
        envFiles: [
          {
            path: '.env.production?token=***',
            exists: true,
            keyCount: 61,
            appliedCount: 60,
            preservedInheritedCount: 1
          }
        ],
        createdCount: 1,
        skippedCount: 1,
        errorCount: 0
      },
      remark: 'Initialized full automation smoke input templates'
    });
  });

  it('generates a redacted smoke input fill plan through a fixed read-only script', async () => {
    const { service, auditLogsService } = createService();
    const commandError = Object.assign(
      new Error('smoke input plan has pending fields token=secret-token'),
      {
        code: 1,
        stdout: JSON.stringify({
          ok: false,
          defaultTargetDir: '/secure?token=secret-token',
          envPrecedence: 'inherited process env > .env.production > .env',
          envFiles: [
            {
              path: '.env.production?token=secret-token',
              exists: true,
              keyCount: 61,
              appliedCount: 60,
              preservedInheritedCount: 1
            }
          ],
          results: [
            {
              key: 'apple_status_real',
              label: 'Apple 官网状态真实登录 smoke',
              path: '/secure/apple-status-smoke.json?token=secret-token',
              pathArg: '--apple-status-real-input',
              envKey: 'APPLE_STATUS_REAL_SMOKE_INPUT',
              smokeCommand:
                "npm run apple-status:real-smoke -- --input '/secure/apple-status-smoke.json?token=secret-token'",
              status: 'missing',
              placeholderPaths: ['$.appleAccount.password'],
              missingRequiredPaths: ['$.appleAccount.appleId'],
              fullAutoWarnings: ['token=secret-token full_auto coverage missing'],
              guidance: 'fill token=secret-token with real disposable account'
            },
            {
              key: 'platform_business_api',
              label: '平台业务 API 全覆盖 smoke',
              path: '/secure/platform-business-api-smoke.json',
              pathArg: '--platform-business-api-input',
              envKey: 'PLATFORM_BUSINESS_API_SMOKE_INPUT',
              smokeCommand:
                "npm run platform-business-api:smoke -- --input '/secure/platform-business-api-smoke.json'",
              status: 'filled_candidate',
              placeholderPaths: [],
              missingRequiredPaths: [],
              fullAutoWarnings: [],
              guidance: 'ready for preflight'
            }
          ],
          nextActions: ['fill token=secret-token']
        }),
        stderr: 'stderr token=secret-token'
      }
    );
    const runner = jest
      .spyOn(
        service as unknown as {
          executeFullAutomationSmokeInputsPlanCommand: (
            command: string,
            args: string[],
            cwd: string,
            timeoutMs: number
          ) => Promise<{ stdout: string; stderr: string }>;
        },
        'executeFullAutomationSmokeInputsPlanCommand'
      )
      .mockRejectedValue(commandError);

    const result = await service.runFullAutomationSmokeInputsPlan(user);

    expect(result.ok).toBe(false);
    expect(result.status).toBe('warning');
    expect(result.exitCode).toBe(1);
    expect(result.args).toEqual(['scripts/full-automation-smoke-inputs-plan.mjs', '--json']);
    expect(result.defaultTargetDir).toBe('/secure?token=***');
    expect(result.envPrecedence).toBe('inherited process env > .env.production > .env');
    expect(result.envFiles).toEqual([
      {
        path: '.env.production?token=***',
        exists: true,
        keyCount: 61,
        appliedCount: 60,
        preservedInheritedCount: 1
      }
    ]);
    expect(result.fillPlan).toEqual([
      {
        key: 'apple_status_real',
        label: 'Apple 官网状态真实登录 smoke',
        status: 'missing',
        path: '/secure/apple-status-smoke.json?token=***',
        pathArg: '--apple-status-real-input',
        envKey: 'APPLE_STATUS_REAL_SMOKE_INPUT',
        smokeCommand:
          "npm run apple-status:real-smoke -- --input '/secure/apple-status-smoke.json?token=***'",
        placeholderPaths: ['$.appleAccount.password'],
        missingRequiredPaths: ['$.appleAccount.appleId'],
        fullAutoWarnings: ['token=*** full_auto coverage missing'],
        guidance: 'fill token=*** with real disposable account'
      },
      {
        key: 'platform_business_api',
        label: '平台业务 API 全覆盖 smoke',
        status: 'filled_candidate',
        path: '/secure/platform-business-api-smoke.json',
        pathArg: '--platform-business-api-input',
        envKey: 'PLATFORM_BUSINESS_API_SMOKE_INPUT',
        smokeCommand:
          "npm run platform-business-api:smoke -- --input '/secure/platform-business-api-smoke.json'",
        placeholderPaths: [],
        missingRequiredPaths: [],
        fullAutoWarnings: [],
        guidance: 'ready for preflight'
      }
    ]);
    expect(result.nextActions).toEqual(['fill token=***']);
    expect(result.outputTail).not.toContain('secret-token');
    expect(result.stdoutTail).not.toContain('secret-token');
    expect(result.stderrTail).not.toContain('secret-token');
    expect(result.message).toContain('missing');
    expect(runner).toHaveBeenCalledWith(
      process.execPath,
      [expect.stringContaining('scripts/full-automation-smoke-inputs-plan.mjs'), '--json'],
      expect.any(String),
      expect.any(Number)
    );
    expect(auditLogsService.create).toHaveBeenCalledWith({
      userId: user.id,
      module: 'ops',
      action: 'ops.automation.smoke_inputs.plan',
      objectType: 'full_automation_smoke_inputs',
      objectId: '/secure?token=***',
      afterData: {
        ok: false,
        status: 'warning',
        defaultTargetDir: '/secure?token=***',
        envPrecedence: 'inherited process env > .env.production > .env',
        envFiles: [
          {
            path: '.env.production?token=***',
            exists: true,
            keyCount: 61,
            appliedCount: 60,
            preservedInheritedCount: 1
          }
        ],
        itemCount: 2,
        pendingCount: 1,
        filledCandidateCount: 1
      },
      remark: 'Generated full automation smoke input fill plan'
    });
  });

  it('runs smoke input preflight through a fixed read-only script and audits failures', async () => {
    const { service, auditLogsService } = createService();
    const commandError = Object.assign(
      new Error('smoke input preflight failed token=secret-token'),
      {
        code: 1,
        stdout: JSON.stringify({
          ok: false,
          defaultTargetDir: '/secure?token=secret-token',
          envPrecedence: 'inherited process env > .env.production > .env',
          envFiles: [
            {
              path: '.env.production?token=secret-token',
              exists: true,
              keyCount: 61,
              appliedCount: 60,
              preservedInheritedCount: 1
            }
          ],
          results: [
            {
              key: 'apple_status_real',
              label: 'Apple 官网状态真实登录 smoke',
              path: '/secure/apple-status-smoke.json?token=secret-token',
              status: 'error',
              issues: ['input file not found token=secret-token'],
              warnings: ['warning token=secret-token']
            },
            {
              key: 'platform_business_api',
              label: '平台业务 API 全覆盖 smoke',
              path: '/secure/platform-business-api-smoke.json',
              status: 'normal',
              issues: [],
              warnings: []
            }
          ],
          nextActions: ['fill token=secret-token']
        }),
        stderr: 'stderr token=secret-token'
      }
    );
    const runner = jest
      .spyOn(
        service as unknown as {
          executeFullAutomationSmokeInputsCheckCommand: (
            command: string,
            args: string[],
            cwd: string,
            timeoutMs: number
          ) => Promise<{ stdout: string; stderr: string }>;
        },
        'executeFullAutomationSmokeInputsCheckCommand'
      )
      .mockRejectedValue(commandError);

    const result = await service.runFullAutomationSmokeInputsCheck(user);

    expect(result.ok).toBe(false);
    expect(result.status).toBe('error');
    expect(result.exitCode).toBe(1);
    expect(result.args).toEqual(['scripts/full-automation-smoke-inputs-check.mjs', '--json']);
    expect(result.defaultTargetDir).toBe('/secure?token=***');
    expect(result.envPrecedence).toBe('inherited process env > .env.production > .env');
    expect(result.envFiles).toEqual([
      {
        path: '.env.production?token=***',
        exists: true,
        keyCount: 61,
        appliedCount: 60,
        preservedInheritedCount: 1
      }
    ]);
    expect(result.checks).toEqual([
      {
        key: 'apple_status_real',
        label: 'Apple 官网状态真实登录 smoke',
        status: 'error',
        path: '/secure/apple-status-smoke.json?token=***',
        message: 'input file not found token=***',
        nextActions: ['input file not found token=***', 'warning token=***']
      },
      {
        key: 'platform_business_api',
        label: '平台业务 API 全覆盖 smoke',
        status: 'normal',
        path: '/secure/platform-business-api-smoke.json',
        message: 'Smoke input is present and passes local preflight checks.',
        nextActions: []
      }
    ]);
    expect(result.nextActions).toEqual(['fill token=***']);
    expect(result.outputTail).not.toContain('secret-token');
    expect(result.stdoutTail).not.toContain('secret-token');
    expect(result.stderrTail).not.toContain('secret-token');
    expect(result.message).toContain('failed');
    expect(runner).toHaveBeenCalledWith(
      process.execPath,
      [expect.stringContaining('scripts/full-automation-smoke-inputs-check.mjs'), '--json'],
      expect.any(String),
      expect.any(Number)
    );
    expect(auditLogsService.create).toHaveBeenCalledWith({
      userId: user.id,
      module: 'ops',
      action: 'ops.automation.smoke_inputs.check',
      objectType: 'full_automation_smoke_inputs',
      objectId: '/secure?token=***',
      afterData: {
        ok: false,
        status: 'error',
        defaultTargetDir: '/secure?token=***',
        envPrecedence: 'inherited process env > .env.production > .env',
        envFiles: [
          {
            path: '.env.production?token=***',
            exists: true,
            keyCount: 61,
            appliedCount: 60,
            preservedInheritedCount: 1
          }
        ],
        checkCount: 2,
        errorCount: 1,
        warningCount: 0,
        normalCount: 1
      },
      remark: 'Ran full automation smoke input preflight'
    });
  });

  it('uses the built-in default Apple action worker when command is omitted', async () => {
    const { service } = createService();
    const restoreCommand = withEnv('APPLE_ACTION_WORKER_COMMAND', undefined);
    const restoreArgs = withEnv('APPLE_ACTION_WORKER_ARGS', undefined);
    const restoreDisabled = withEnv('APPLE_ACTION_WORKER_DISABLED', undefined);

    try {
      const result = await service.appleActionRuntimeDiagnostics();
      const commandCheck = result.checks.find((item) => item.key === 'action_worker_command');

      expect(result.workerConfigured).toBe(true);
      expect(result.config.usingBuiltInDefault).toBe(true);
      expect(result.config.disabledByEnv).toBe(false);
      expect(result.config.argsCount).toBe(1);
      expect(commandCheck).toEqual(
        expect.objectContaining({
          status: 'normal',
          message: expect.stringContaining('内置默认动作 Worker')
        })
      );
      expect(result.config.productionVerification.verified).toBe(false);
      expect(result.metrics?.actionProductionVerified).toBe(false);
      expect(JSON.stringify(result)).not.toContain('secret');
    } finally {
      restoreCommand();
      restoreArgs();
      restoreDisabled();
    }
  });

  it('reports Apple action runtime as manual-safe when the action worker is explicitly disabled', async () => {
    const { service } = createService();
    const restoreCommand = withEnv('APPLE_ACTION_WORKER_COMMAND', undefined);
    const restoreArgs = withEnv('APPLE_ACTION_WORKER_ARGS', undefined);
    const restoreStrict = withEnv('APPLE_ACTION_WORKER_STRICT', undefined);
    const restoreDisabled = withEnv('APPLE_ACTION_WORKER_DISABLED', 'true');

    try {
      const result = await service.appleActionRuntimeDiagnostics();
      const commandCheck = result.checks.find((item) => item.key === 'action_worker_command');
      const productionCheck = result.checks.find((item) => item.key === 'production_verification');

      expect(result.workerConfigured).toBe(false);
      expect(result.config.disabledByEnv).toBe(true);
      expect(result.config.usingBuiltInDefault).toBe(false);
      expect(result.checks.map((item) => item.key)).toEqual(
        expect.arrayContaining([
          'action_worker_command',
          'action_worker_args',
          'contract_check_required',
          'production_verification'
        ])
      );
      expect(commandCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('APPLE_ACTION_WORKER_DISABLED=true')
        })
      );
      expect(productionCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('尚未发现')
        })
      );
      expect(result.config.productionVerification.verified).toBe(false);
      expect(result.metrics?.actionProductionVerified).toBe(false);
      expect(JSON.stringify(result)).not.toContain('secret');
    } finally {
      restoreCommand();
      restoreArgs();
      restoreStrict();
      restoreDisabled();
    }
  });

  it('reports Apple action production verification only from real action worker success payloads', async () => {
    const { service, prisma } = createService();
    const restoreCommand = withEnv('APPLE_ACTION_WORKER_COMMAND', '/usr/bin/node');
    const restoreArgs = withEnv('APPLE_ACTION_WORKER_ARGS', '["worker.js","--mode=prod"]');
    const restoreStrict = withEnv('APPLE_ACTION_WORKER_STRICT', 'true');
    const currentFingerprint = appleActionWorkerConfigFingerprint('/usr/bin/node', [
      'worker.js',
      '--mode=prod'
    ]);

    (prisma.automationTask.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        taskType: 'cancel_subscription',
        resultPayload: {
          source: 'apple_action_worker',
          workerStatus: 'manual_required',
          message: 'needs verification'
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        taskType: 'topup',
        resultPayload: {
          source: 'apple_action_worker',
          taskType: 'topup',
          workerConfigFingerprint: 'sha256:old-worker-config',
          workerStatus: 'success',
          applePageEvidence: {
            actionType: 'topup',
            pageUrl: 'https://account.apple.com/billing/topup',
            pageTitle: 'Apple Account Balance',
            completedAt: now.toISOString(),
            evidenceSummary: 'old worker topup finished on Apple page',
            resultState: 'completed'
          }
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        taskType: 'topup',
        resultPayload: {
          source: 'apple_action_worker',
          taskType: 'topup',
          workerConfigFingerprint: currentFingerprint,
          workerStatus: 'success',
          message: 'fake success without page evidence'
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        taskType: 'cancel_subscription',
        resultPayload: {
          source: 'apple_action_worker',
          taskType: 'cancel_subscription',
          workerConfigFingerprint: currentFingerprint,
          workerStatus: 'success',
          message: 'cancel finished on non-HTTPS Apple page',
          applePageEvidence: {
            actionType: 'cancel_subscription',
            pageUrl: 'http://account.apple.com/subscriptions',
            pageTitle: 'Apple Account Subscriptions',
            completedAt: now.toISOString(),
            evidenceSummary: 'cancel finished on non-HTTPS Apple page',
            resultState: 'completed'
          }
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        taskType: 'topup',
        resultPayload: {
          source: 'apple_action_worker',
          taskType: 'topup',
          workerConfigFingerprint: currentFingerprint,
          workerStatus: 'success',
          message: 'topup finished on Apple page',
          applePageEvidence: {
            actionType: 'topup',
            pageUrl: 'https://account.apple.com/billing/topup',
            pageTitle: 'Apple Account Balance',
            completedAt: now.toISOString(),
            evidenceSummary: 'topup finished on Apple page',
            resultState: 'completed'
          },
          workerPayload: {
            receipt: 'R-10001'
          }
        },
        finishedAt: now,
        updatedAt: now
      }
    ]);

    try {
      const result = await service.appleActionRuntimeDiagnostics();
      const productionCheck = result.checks.find((item) => item.key === 'production_verification');
      const contractCheck = result.checks.find((item) => item.key === 'contract_check_required');

      expect(result.status).toBe('warning');
      expect(result.workerConfigured).toBe(true);
      expect(result.config.argsCount).toBe(2);
      expect(result.config.productionVerification).toEqual({
        verified: false,
        taskId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        taskType: 'topup',
        finishedAt: now.toISOString(),
        evidenceSummary: 'topup finished on Apple page',
        workerConfigFingerprint: currentFingerprint,
        evidenceRequiredFingerprint: currentFingerprint,
        verifiedTaskCount: 1,
        requiredTaskCount: 5,
        missingTaskTypes: [
          'cancel_subscription',
          'change_phone',
          'change_security',
          'check_renewal'
        ]
      });
      expect(result.config.productionVerificationByTaskType).toEqual([
        expect.objectContaining({
          taskType: 'topup',
          verified: true,
          workerConfigFingerprint: currentFingerprint
        }),
        expect.objectContaining({
          taskType: 'cancel_subscription',
          verified: false,
          evidenceRequiredFingerprint: currentFingerprint
        }),
        expect.objectContaining({
          taskType: 'change_phone',
          verified: false,
          evidenceRequiredFingerprint: currentFingerprint
        }),
        expect.objectContaining({
          taskType: 'change_security',
          verified: false,
          evidenceRequiredFingerprint: currentFingerprint
        }),
        expect.objectContaining({
          taskType: 'check_renewal',
          verified: false,
          evidenceRequiredFingerprint: currentFingerprint
        })
      ]);
      expect(productionCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('当前执行器配置指纹')
        })
      );
      expect(contractCheck).toEqual(
        expect.objectContaining({
          status: 'warning'
        })
      );
      expect(result.metrics?.actionProductionVerified).toBe(false);
      expect(result.metrics?.actionProductionVerifiedTaskCount).toBe(1);
    } finally {
      restoreCommand();
      restoreArgs();
      restoreStrict();
    }
  });

  it('reports Apple action runtime as fully verified only when every action type has page evidence', async () => {
    const { service, prisma } = createService();
    const restoreCommand = withEnv('APPLE_ACTION_WORKER_COMMAND', '/usr/bin/node');
    const restoreArgs = withEnv('APPLE_ACTION_WORKER_ARGS', '["worker.js","--mode=prod"]');
    const currentFingerprint = appleActionWorkerConfigFingerprint('/usr/bin/node', [
      'worker.js',
      '--mode=prod'
    ]);
    const actionTasks = [
      'topup',
      'cancel_subscription',
      'change_phone',
      'change_security',
      'check_renewal'
    ] as const;

    (prisma.automationTask.findMany as jest.Mock).mockResolvedValueOnce(
      actionTasks.map((taskType, index) => ({
        id: `eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee${index}`,
        taskType,
        resultPayload: {
          source: 'apple_action_worker',
          workerConfigFingerprint: currentFingerprint,
          workerStatus: 'success',
          applePageEvidence: {
            actionType: taskType,
            pageUrl: `https://account.apple.com/actions/${taskType}`,
            completedAt: now.toISOString(),
            evidenceSummary: `${taskType} finished on Apple page`
          }
        },
        finishedAt: new Date(now.getTime() + index * 1000),
        updatedAt: now
      }))
    );

    try {
      const result = await service.appleActionRuntimeDiagnostics();

      expect(result.status).toBe('normal');
      expect(result.config.productionVerification).toEqual(
        expect.objectContaining({
          verified: true,
          verifiedTaskCount: 5,
          requiredTaskCount: 5,
          missingTaskTypes: [],
          workerConfigFingerprint: currentFingerprint,
          evidenceRequiredFingerprint: currentFingerprint
        })
      );
      expect(result.config.productionVerificationByTaskType.every((item) => item.verified)).toBe(
        true
      );
      expect(result.metrics?.actionProductionVerified).toBe(true);
    } finally {
      restoreCommand();
      restoreArgs();
    }
  });

  it('reports Apple action runtime argument parse errors instead of hiding them', async () => {
    const { service } = createService();
    const restoreCommand = withEnv('APPLE_ACTION_WORKER_COMMAND', '/usr/bin/node');
    const restoreArgs = withEnv('APPLE_ACTION_WORKER_ARGS', '{"bad":true}');

    try {
      const result = await service.appleActionRuntimeDiagnostics();
      const argsCheck = result.checks.find((item) => item.key === 'action_worker_args');

      expect(result.status).toBe('error');
      expect(result.config.argsParseOk).toBe(false);
      expect(argsCheck).toEqual(
        expect.objectContaining({
          status: 'error',
          message: expect.stringContaining('字符串数组 JSON')
        })
      );
    } finally {
      restoreCommand();
      restoreArgs();
    }
  });

  it('uses the built-in default Apple balance worker when command is omitted', async () => {
    const { service } = createService();
    const restoreCommand = withEnv('APPLE_BALANCE_WORKER_COMMAND', undefined);
    const restoreArgs = withEnv('APPLE_BALANCE_WORKER_ARGS', undefined);
    const restoreDisabled = withEnv('APPLE_BALANCE_WORKER_DISABLED', undefined);

    try {
      const result = await service.appleBalanceRuntimeDiagnostics();
      const commandCheck = result.checks.find((item) => item.key === 'balance_worker_command');

      expect(result.workerConfigured).toBe(true);
      expect(result.config.usingBuiltInDefault).toBe(true);
      expect(result.config.disabledByEnv).toBe(false);
      expect(result.config.argsCount).toBe(1);
      expect(commandCheck).toEqual(
        expect.objectContaining({
          status: 'normal',
          message: expect.stringContaining('内置默认余额 Worker')
        })
      );
      expect(result.config.productionVerification.verified).toBe(false);
      expect(result.metrics?.balanceProductionVerified).toBe(false);
      expect(JSON.stringify(result)).not.toContain('secret');
    } finally {
      restoreCommand();
      restoreArgs();
      restoreDisabled();
    }
  });

  it('reports Apple balance runtime as snapshot-only when the balance worker is explicitly disabled', async () => {
    const { service } = createService();
    const restoreCommand = withEnv('APPLE_BALANCE_WORKER_COMMAND', undefined);
    const restoreArgs = withEnv('APPLE_BALANCE_WORKER_ARGS', undefined);
    const restoreStrict = withEnv('APPLE_BALANCE_WORKER_STRICT', undefined);
    const restoreDisabled = withEnv('APPLE_BALANCE_WORKER_DISABLED', 'true');

    try {
      const result = await service.appleBalanceRuntimeDiagnostics();
      const commandCheck = result.checks.find((item) => item.key === 'balance_worker_command');
      const productionCheck = result.checks.find((item) => item.key === 'production_verification');

      expect(result.workerConfigured).toBe(false);
      expect(result.config.disabledByEnv).toBe(true);
      expect(result.config.usingBuiltInDefault).toBe(false);
      expect(result.checks.map((item) => item.key)).toEqual(
        expect.arrayContaining([
          'balance_worker_command',
          'balance_worker_args',
          'contract_check_required',
          'production_verification'
        ])
      );
      expect(commandCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('APPLE_BALANCE_WORKER_DISABLED=true')
        })
      );
      expect(productionCheck).toEqual(
        expect.objectContaining({
          status: 'warning',
          message: expect.stringContaining('系统余额快照')
        })
      );
      expect(result.config.productionVerification.verified).toBe(false);
      expect(result.metrics?.balanceProductionVerified).toBe(false);
      expect(JSON.stringify(result)).not.toContain('secret');
    } finally {
      restoreCommand();
      restoreArgs();
      restoreStrict();
      restoreDisabled();
    }
  });

  it('reports Apple balance production verification only from real balance worker success payloads', async () => {
    const { service, prisma } = createService();
    const restoreCommand = withEnv('APPLE_BALANCE_WORKER_COMMAND', '/usr/bin/node');
    const restoreArgs = withEnv('APPLE_BALANCE_WORKER_ARGS', '["balance-worker.js"]');
    const restoreStrict = withEnv('APPLE_BALANCE_WORKER_STRICT', 'true');
    const currentFingerprint = appleBalanceWorkerConfigFingerprint('/usr/bin/node', [
      'balance-worker.js'
    ]);

    (prisma.automationTask.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        resultPayload: {
          source: 'system_snapshot',
          balance: '999.99',
          message: 'system balance snapshot'
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        resultPayload: {
          source: 'apple_balance_worker',
          balance: '12.34',
          currency: 'USD',
          message: 'fake balance without page evidence'
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: '11111111-1111-4111-8111-111111111111',
        resultPayload: {
          source: 'apple_balance_worker',
          workerStatus: 'success',
          workerConfigFingerprint: 'sha256:old-balance-worker-config',
          balance: '66.66',
          currency: 'USD',
          applePageEvidence: {
            pageUrl: 'https://account.apple.com/billing',
            pageTitle: 'Apple Account Balance',
            checkedAt: now.toISOString(),
            pageSummary: 'old balance worker config evidence'
          },
          message: 'old balance worker config evidence'
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        resultPayload: {
          source: 'apple_balance_worker',
          workerStatus: 'success',
          workerConfigFingerprint: currentFingerprint,
          balance: '12.34',
          currency: 'USD',
          applePageEvidence: {
            pageUrl: 'https://account.apple.com/billing',
            pageTitle: 'Apple Account Balance',
            checkedAt: now.toISOString(),
            pageSummary: 'balance loaded from Apple page'
          },
          message: 'balance loaded from Apple page'
        },
        finishedAt: now,
        updatedAt: now
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        resultPayload: {
          source: 'apple_balance_worker',
          workerStatus: 'success',
          workerConfigFingerprint: currentFingerprint,
          balance: '88.88',
          currency: 'USD',
          applePageEvidence: {
            pageUrl: 'http://account.apple.com/billing',
            pageTitle: 'Apple Account Balance',
            checkedAt: now.toISOString(),
            pageSummary: 'non-HTTPS balance page'
          },
          message: 'non-HTTPS balance page'
        },
        finishedAt: new Date(now.getTime() + 1000),
        updatedAt: now
      }
    ]);

    try {
      const result = await service.appleBalanceRuntimeDiagnostics();
      const productionCheck = result.checks.find((item) => item.key === 'production_verification');
      const contractCheck = result.checks.find((item) => item.key === 'contract_check_required');

      expect(result.status).toBe('normal');
      expect(result.workerConfigured).toBe(true);
      expect(result.config.argsCount).toBe(1);
      expect(result.config.workerConfigFingerprint).toBe(currentFingerprint);
      expect(result.config.productionVerification).toEqual({
        verified: true,
        taskId: '22222222-2222-4222-8222-222222222222',
        finishedAt: now.toISOString(),
        balance: '12.34',
        currency: 'USD',
        evidenceSummary: 'balance loaded from Apple page',
        workerConfigFingerprint: currentFingerprint,
        evidenceRequiredFingerprint: currentFingerprint
      });
      expect(productionCheck).toEqual(
        expect.objectContaining({
          status: 'normal',
          message: expect.stringContaining('balance loaded from Apple page')
        })
      );
      expect(contractCheck).toEqual(
        expect.objectContaining({
          status: 'normal'
        })
      );
      expect(result.metrics?.balanceProductionVerified).toBe(true);
      expect(result.metrics?.balanceVerificationValue).toBe('12.34');
      expect(result.metrics?.balanceWorkerConfigFingerprint).toBe(currentFingerprint);
      expect(result.metrics?.balanceVerificationWorkerConfigFingerprint).toBe(currentFingerprint);
    } finally {
      restoreCommand();
      restoreArgs();
      restoreStrict();
    }
  });

  it('reports Apple balance runtime argument parse errors instead of hiding them', async () => {
    const { service } = createService();
    const restoreCommand = withEnv('APPLE_BALANCE_WORKER_COMMAND', '/usr/bin/node');
    const restoreArgs = withEnv('APPLE_BALANCE_WORKER_ARGS', '{"bad":true}');

    try {
      const result = await service.appleBalanceRuntimeDiagnostics();
      const argsCheck = result.checks.find((item) => item.key === 'balance_worker_args');

      expect(result.status).toBe('error');
      expect(result.config.argsParseOk).toBe(false);
      expect(argsCheck).toEqual(
        expect.objectContaining({
          status: 'error',
          message: expect.stringContaining('字符串数组 JSON')
        })
      );
    } finally {
      restoreCommand();
      restoreArgs();
    }
  });

  it('starts platform OAuth with encrypted app key and stores state', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    jest.spyOn(prisma.systemParameter, 'findUnique').mockResolvedValueOnce({
      id: '88888888-8888-4888-8888-888888888888',
      key: 'platform_auth_telegram',
      value: {
        authMode: 'oauth',
        appKeyEncrypted: 'encrypted:telegram-client-id',
        authorizationUrl: 'https://auth.vendor.test/oauth',
        tokenUrl: 'https://auth.vendor.test/oauth/token',
        redirectUri: 'https://admin.example.com/api/ops/platforms/telegram/oauth/callback',
        scopes: ['message.send'],
        clientIdParam: 'client_id'
      },
      group: 'platform_auth',
      remark: 'Telegram 授权配置',
      updatedByUserId: user.id,
      createdAt: now,
      updatedAt: now
    });

    const result = await service.startPlatformOAuth('telegram', {}, user);
    const authorizationUrl = new URL(result.authorizationUrl);

    expect(result.platform).toBe('telegram');
    expect(result.redirectUri).toBe(
      'https://admin.example.com/api/ops/platforms/telegram/oauth/callback'
    );
    expect(authorizationUrl.origin).toBe('https://auth.vendor.test');
    expect(authorizationUrl.searchParams.get('client_id')).toBe('telegram-client-id');
    expect(authorizationUrl.searchParams.get('redirect_uri')).toBe(result.redirectUri);
    expect(authorizationUrl.searchParams.get('response_type')).toBe('code');
    expect(authorizationUrl.searchParams.get('scope')).toBe('message.send');
    expect(authorizationUrl.searchParams.get('state')).toBeTruthy();
    expect(fieldEncryptionService.decrypt).toHaveBeenCalledWith('encrypted:telegram-client-id');
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          group: 'platform_oauth_state',
          value: expect.objectContaining({
            platform: 'telegram',
            status: 'pending',
            tokenUrl: 'https://auth.vendor.test/oauth/token',
            expiresAt: '2026-06-18T00:10:00.000Z'
          })
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_start',
          status: 'success',
          requestCount: 0,
          errorRate: new PrismaNamespace.Decimal(0)
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'ops',
        action: 'ops.platform.oauth.start'
      })
    );
  });

  it('blocks placeholder platform OAuth start URLs before storing state', async () => {
    const { service, prisma } = createService();
    jest.spyOn(prisma.systemParameter, 'findUnique').mockResolvedValueOnce({
      id: '88888888-8888-4888-8888-888888888888',
      key: 'platform_auth_telegram',
      value: {
        authMode: 'oauth',
        appKeyEncrypted: 'encrypted:telegram-client-id',
        authorizationUrl: 'https://auth.example.com/oauth',
        tokenUrl: 'https://auth.vendor.test/oauth/token',
        redirectUri: 'https://admin.example.com/api/ops/platforms/telegram/oauth/callback',
        scopes: ['message.send'],
        clientIdParam: 'client_id'
      },
      group: 'platform_auth',
      remark: 'Telegram 授权配置',
      updatedByUserId: user.id,
      createdAt: now,
      updatedAt: now
    });

    await expect(service.startPlatformOAuth('telegram', {}, user)).rejects.toThrow('示例占位 URL');

    expect(prisma.systemParameter.upsert).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_start',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('示例占位 URL'),
          metadata: expect.objectContaining({
            reason: 'placeholder_oauth_authorization_url'
          })
        })
      })
    );
  });

  it('handles platform OAuth callback with valid state and exchanges token', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(
        JSON.stringify({
          access_token: 'live-access-token-123456',
          refresh_token: 'live-refresh-token-654321',
          expires_in: 3600,
          scope: 'message.send order.read',
          token_type: 'Bearer'
        })
      )
    } as unknown as Response);
    mockPendingOAuthState(prisma);

    const result = await service.handlePlatformOAuthCallback('telegram', {
      state: 'state-123',
      code: 'auth-code-abc123'
    });

    expect(result.status).toBe('exchanged');
    expect(result.stateValid).toBe(true);
    expect(result.signatureVerified).toBe(true);
    expect(result.signatureRequired).toBe(false);
    expect(result.codeReceived).toBe(true);
    expect(result.tokenExchanged).toBe(true);
    expect(fieldEncryptionService.hash).toHaveBeenCalledWith('state-123');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://auth.vendor.test/oauth/token',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          accept: 'application/json',
          'content-type': 'application/x-www-form-urlencoded'
        })
      })
    );
    const tokenBody = (fetchMock.mock.calls[0]?.[1] as RequestInit).body as URLSearchParams;
    expect(tokenBody.get('grant_type')).toBe('authorization_code');
    expect(tokenBody.get('code')).toBe('auth-code-abc123');
    expect(tokenBody.get('redirect_uri')).toBe(
      'https://admin.example.com/api/ops/platforms/telegram/oauth/callback'
    );
    expect(tokenBody.get('client_id')).toBe('telegram-client-id');
    expect(tokenBody.get('client_secret')).toBe('telegram-client-secret');
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith('live-access-token-123456');
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith('live-refresh-token-654321');
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'platform_auth_telegram' },
        update: expect.objectContaining({
          value: expect.objectContaining({
            accessTokenEncrypted: 'encrypted:live-access-token-123456',
            accessTokenTail: '3456',
            refreshTokenEncrypted: 'encrypted:live-refresh-token-654321',
            refreshTokenTail: '4321',
            tokenExpiresAt: '2026-06-18T01:00:00.000Z',
            scopes: ['message.send', 'order.read']
          })
        })
      })
    );
    expect(prisma.systemParameter.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: '99999999-9999-4999-8999-999999999999' },
        data: expect.objectContaining({
          value: expect.objectContaining({
            status: 'exchanged',
            authorizationCodeTail: 'c123',
            tokenExchangeStatus: 'success',
            tokenExpiresAt: '2026-06-18T01:00:00.000Z'
          })
        })
      })
    );
    const stateUpdate = (prisma.systemParameter.update as jest.Mock).mock.calls[0]?.[0]?.data
      ?.value;
    expect(stateUpdate).not.toHaveProperty('authorizationCodeEncrypted');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_token_exchange',
          status: 'success'
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_callback',
          status: 'success',
          requestCount: 0
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'ops',
        action: 'ops.platform.oauth.token_exchange'
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'ops',
        action: 'ops.platform.oauth.callback'
      })
    );
    fetchMock.mockRestore();
  });

  it('blocks placeholder OAuth token exchange URL before HTTP request', async () => {
    const { service, prisma } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'oauth',
        appKey: 'telegram-client-id',
        appSecret: 'telegram-client-secret',
        tokenUrl: 'https://auth.example.com/oauth/token'
      },
      user
    );
    mockPendingOAuthState(prisma);
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('placeholder OAuth token exchange should not be called'));

    const result = await service.handlePlatformOAuthCallback('telegram', {
      state: 'state-123',
      code: 'auth-code-abc123'
    });

    expect(result.status).toBe('failed');
    expect(result.tokenExchanged).toBe(false);
    expect(result.message).toContain('示例占位 URL');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_token_exchange',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('示例占位 URL'),
          metadata: expect.objectContaining({
            externalRequestSent: false,
            reason: 'placeholder_oauth_token_url'
          })
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_callback',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('示例占位 URL')
        })
      })
    );
  });

  it('verifies signed platform OAuth callback before exchanging token', async () => {
    const { service, prisma } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'oauth',
        callbackSignatureMode: 'hmac_sha256',
        callbackSignatureLocation: 'query',
        callbackSignatureName: 'sign',
        callbackTimestampName: 'timestamp',
        appKey: 'telegram-client-id',
        appSecret: 'telegram-client-secret',
        tokenUrl: 'https://auth.vendor.test/oauth/token'
      },
      user
    );
    mockPendingOAuthState(prisma);
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(
        JSON.stringify({
          access_token: 'signed-access-token-123456',
          expires_in: 3600,
          token_type: 'Bearer'
        })
      )
    } as unknown as Response);
    const timestamp = now.toISOString();
    const canonical = ['GET', 'telegram', timestamp, 'code=auth-code-abc123&state=state-123'].join(
      '\n'
    );
    const signature = createHmac('sha256', 'telegram-client-secret')
      .update(canonical)
      .digest('hex');

    const result = await service.handlePlatformOAuthCallback('telegram', {
      state: 'state-123',
      code: 'auth-code-abc123',
      query: {
        state: 'state-123',
        code: 'auth-code-abc123',
        timestamp,
        sign: signature
      }
    });

    expect(result.status).toBe('exchanged');
    expect(result.signatureRequired).toBe(true);
    expect(result.signatureVerified).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://auth.vendor.test/oauth/token',
      expect.objectContaining({ method: 'POST' })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_callback',
          status: 'success',
          requestCount: 0,
          metadata: expect.objectContaining({
            signatureRequired: true,
            signatureVerified: true,
            signatureLocation: 'query'
          })
        })
      })
    );
  });

  it('does not exchange OAuth code when callback signature is invalid', async () => {
    const { service, prisma } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'oauth',
        callbackSignatureMode: 'hmac_sha256',
        callbackSignatureLocation: 'query',
        callbackSignatureName: 'sign',
        callbackTimestampName: 'timestamp',
        appKey: 'telegram-client-id',
        appSecret: 'telegram-client-secret',
        tokenUrl: 'https://auth.vendor.test/oauth/token'
      },
      user
    );
    mockPendingOAuthState(prisma);
    (prisma.systemParameter.upsert as jest.Mock).mockClear();
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch');

    const result = await service.handlePlatformOAuthCallback('telegram', {
      state: 'state-123',
      code: 'auth-code-abc123',
      query: {
        state: 'state-123',
        code: 'auth-code-abc123',
        timestamp: now.toISOString(),
        sign: 'bad-signature'
      }
    });

    expect(result.status).toBe('failed');
    expect(result.signatureRequired).toBe(true);
    expect(result.signatureVerified).toBe(false);
    expect(result.tokenExchanged).toBe(false);
    expect(result.message).toContain('签名不匹配');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.systemParameter.upsert).not.toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'platform_auth_telegram' }
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_callback',
          status: 'failed',
          requestCount: 0,
          metadata: expect.objectContaining({
            signatureRequired: true,
            signatureVerified: false
          })
        })
      })
    );
  });

  it('refreshes platform OAuth token with saved refresh token', async () => {
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(
        JSON.stringify({
          access_token: 'refreshed-access-token-123456',
          expires_in: 7200,
          scope: 'message.send order.read',
          token_type: 'Bearer'
        })
      )
    } as unknown as Response);

    const result = await service.refreshPlatformOAuthToken('telegram', user);

    expect(result.status).toBe('refreshed');
    expect(result.tokenRefreshed).toBe(true);
    expect(result.authorization?.accessTokenTail).toBe('3456');
    expect(result.log).toEqual(
      expect.objectContaining({
        platform: 'telegram',
        syncType: 'oauth_token_refresh',
        status: 'success',
        requestCount: 1,
        errorRate: '0',
        metadata: expect.objectContaining({
          action: 'oauth_token_refresh',
          externalRequestSent: true,
          oauthRefreshConfigFingerprint: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
          accessTokenTail: '3456',
          tokenExpiresAt: '2026-06-18T02:00:00.000Z'
        })
      })
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://auth.vendor.test/oauth/token',
      expect.objectContaining({
        method: 'POST'
      })
    );
    const tokenBody = (fetchMock.mock.calls[0]?.[1] as RequestInit).body as URLSearchParams;
    expect(tokenBody.get('grant_type')).toBe('refresh_token');
    expect(tokenBody.get('refresh_token')).toBe('refresh-token-654321');
    expect(tokenBody.get('client_id')).toBe('telegram-client-id');
    expect(tokenBody.get('client_secret')).toBe('telegram-client-secret');
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith('refreshed-access-token-123456');
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'platform_auth_telegram' },
        update: expect.objectContaining({
          value: expect.objectContaining({
            accessTokenEncrypted: 'encrypted:refreshed-access-token-123456',
            accessTokenTail: '3456',
            refreshTokenEncrypted: 'encrypted:refresh-token-654321',
            refreshTokenTail: '4321',
            tokenExpiresAt: '2026-06-18T02:00:00.000Z',
            scopes: ['message.send', 'order.read']
          }),
          updatedByUserId: user.id
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_token_refresh',
          status: 'success',
          requestCount: 1,
          metadata: expect.objectContaining({
            externalRequestSent: true,
            oauthRefreshConfigFingerprint: expect.stringMatching(/^sha256:[a-f0-9]{64}$/)
          })
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: user.id,
        module: 'ops',
        action: 'ops.platform.oauth.refresh'
      })
    );
    fetchMock.mockRestore();
  });

  it('blocks placeholder OAuth refresh token URL before HTTP request', async () => {
    const { service, prisma } = createService();
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('placeholder OAuth refresh should not be called'));
    jest.spyOn(prisma.systemParameter, 'findUnique').mockResolvedValueOnce({
      id: '77777777-7777-4777-8777-777777777777',
      key: 'platform_auth_telegram',
      value: {
        authMode: 'oauth',
        appKeyEncrypted: 'encrypted:telegram-client-id',
        appSecretEncrypted: 'encrypted:telegram-client-secret',
        refreshTokenEncrypted: 'encrypted:refresh-token-654321',
        tokenUrl: 'https://auth.example.com/oauth/token'
      },
      group: 'platform_auth',
      remark: 'Telegram 授权配置',
      updatedByUserId: user.id,
      createdAt: now,
      updatedAt: now
    });

    const result = await service.refreshPlatformOAuthToken('telegram', user);

    expect(result.status).toBe('failed');
    expect(result.tokenRefreshed).toBe(false);
    expect(result.message).toContain('示例占位 URL');
    expect(result.log).toEqual(
      expect.objectContaining({
        platform: 'telegram',
        syncType: 'oauth_token_refresh',
        status: 'failed',
        requestCount: 0,
        metadata: expect.objectContaining({
          action: 'oauth_token_refresh',
          externalRequestSent: false,
          reason: 'placeholder_oauth_token_url'
        })
      })
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_token_refresh',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('示例占位 URL'),
          metadata: expect.objectContaining({
            externalRequestSent: false,
            reason: 'placeholder_oauth_token_url'
          })
        })
      })
    );
  });

  it('does not mark platform OAuth refresh success when refresh token is missing', async () => {
    const { service, prisma } = createService();
    const fetchMock = jest.spyOn(globalThis, 'fetch');
    jest.spyOn(prisma.systemParameter, 'findUnique').mockResolvedValueOnce({
      id: '77777777-7777-4777-8777-777777777777',
      key: 'platform_auth_telegram',
      value: {
        authMode: 'oauth',
        appKeyEncrypted: 'encrypted:telegram-client-id',
        appSecretEncrypted: 'encrypted:telegram-client-secret',
        accessTokenEncrypted: 'encrypted:access-token-123456',
        tokenUrl: 'https://auth.vendor.test/oauth/token'
      },
      group: 'platform_auth',
      remark: 'Telegram 授权配置',
      updatedByUserId: user.id,
      createdAt: now,
      updatedAt: now
    });

    const result = await service.refreshPlatformOAuthToken('telegram', user);

    expect(result.status).toBe('failed');
    expect(result.tokenRefreshed).toBe(false);
    expect(result.message).toContain('refreshToken is required');
    expect(result.log).toEqual(
      expect.objectContaining({
        platform: 'telegram',
        syncType: 'oauth_token_refresh',
        status: 'failed',
        requestCount: 0,
        metadata: expect.objectContaining({
          action: 'oauth_token_refresh',
          externalRequestSent: false,
          reason: 'oauth_refresh_token_missing'
        })
      })
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: 'telegram',
          syncType: 'oauth_token_refresh',
          status: 'failed',
          requestCount: 0,
          metadata: expect.objectContaining({
            externalRequestSent: false,
            reason: 'oauth_refresh_token_missing'
          })
        })
      })
    );
    fetchMock.mockRestore();
  });

  it('refreshes expiring platform OAuth tokens in batch', async () => {
    const { service, prisma } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    await service.savePlatformAuthorization(
      'telegram',
      {
        authMode: 'oauth',
        appKey: 'telegram-client-id',
        appSecret: 'telegram-client-secret',
        accessToken: 'old-access-token',
        refreshToken: 'refresh-token-654321',
        tokenUrl: 'https://auth.vendor.test/oauth/token',
        tokenExpiresAt: '2026-06-18T00:30:00.000Z'
      },
      user
    );
    (prisma.platformSyncLog.create as jest.Mock).mockClear();
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(
        JSON.stringify({
          access_token: 'batch-refreshed-access-token-123456',
          expires_in: 7200,
          token_type: 'Bearer'
        })
      )
    } as unknown as Response);

    const result = await service.refreshExpiringPlatformOAuthTokens(user);

    expect(result.scannedCount).toBe(1);
    expect(result.eligibleCount).toBe(1);
    expect(result.refreshedCount).toBe(1);
    expect(result.failedCount).toBe(0);
    expect(result.items[0]?.status).toBe('refreshed');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://auth.vendor.test/oauth/token',
      expect.objectContaining({ method: 'POST' })
    );
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'platform_auth_telegram' },
        update: expect.objectContaining({
          value: expect.objectContaining({
            accessTokenEncrypted: 'encrypted:batch-refreshed-access-token-123456'
          })
        })
      })
    );
  });

  it('marks platform OAuth callback failed when token exchange fails', async () => {
    const { service, prisma } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 400,
      headers: {
        get: jest.fn().mockReturnValue('application/json')
      },
      text: jest.fn().mockResolvedValue(
        JSON.stringify({
          error: 'invalid_grant',
          error_description: 'authorization code expired'
        })
      )
    } as unknown as Response);
    mockPendingOAuthState(prisma);

    const result = await service.handlePlatformOAuthCallback('telegram', {
      state: 'state-123',
      code: 'auth-code-abc123'
    });

    expect(result.status).toBe('failed');
    expect(result.tokenExchanged).toBe(false);
    expect(result.message).toContain('authorization code expired');
    expect(prisma.systemParameter.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          value: expect.objectContaining({
            status: 'failed',
            tokenExchangeStatus: 'failed',
            tokenExchangeError: expect.stringContaining('authorization code expired')
          })
        })
      })
    );
    expect(prisma.systemParameter.upsert).not.toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'platform_auth_telegram' }
      })
    );
  });

  it('triggers platform authorization invalid notification for required unconfigured platform', async () => {
    const { service, prisma, notificationsService } = createService();
    jest.spyOn(prisma.systemParameter, 'findUnique').mockResolvedValue(null);

    const result = await service.platformStatus('telegram');
    await new Promise((resolve) => setImmediate(resolve));

    expect(result.authorizationStatus).toBe('not_configured');
    expect(notificationsService.triggerEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCode: 'platform.auth.invalid',
        module: 'platform'
      })
    );
  });

  it('triggers platform authorization expiring notification when token expires within 7 days', async () => {
    const { service, prisma, notificationsService } = createService();
    jest.spyOn(Date, 'now').mockReturnValue(now.getTime());
    jest.spyOn(prisma.platformSyncLog, 'findMany').mockResolvedValue([
      {
        id: '66666666-6666-4666-8666-666666666666',
        platform: 'telegram',
        syncType: 'test',
        status: 'success',
        requestCount: 1,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: null,
        startedAt: now,
        finishedAt: now,
        metadata: {
          tokenExpiresAt: '2026-06-22T00:00:00.000Z'
        },
        createdAt: now
      }
    ]);

    jest.spyOn(prisma.telegramConfig, 'count').mockResolvedValue(1);

    const result = await service.platformStatus('telegram');
    await new Promise((resolve) => setImmediate(resolve));

    expect(result.authorizationStatus).toBe('expiring');
    expect(result.tokenExpiresAt).toBe('2026-06-22T00:00:00.000Z');
    expect(notificationsService.triggerEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCode: 'platform.auth.expiring',
        module: 'platform'
      })
    );
  });
});
