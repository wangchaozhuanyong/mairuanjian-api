import { BadRequestException } from '@nestjs/common';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { SourcePlatformsService } from './source-platforms.service';

describe('SourcePlatformsService', () => {
  function createService(prismaOverrides?: Partial<PrismaService>) {
    const platform = {
      id: '22222222-2222-4222-8222-222222222222',
      name: '微信渠道',
      feeRate: { toString: () => '0' },
      feeFixed: { toString: () => '0' },
      status: 'active',
      remark: null,
      createdAt: new Date('2026-06-18T00:00:00.000Z'),
      updatedAt: new Date('2026-06-18T00:00:00.000Z')
    };
    const prisma = {
      sourcePlatform: {
        findFirst: jest.fn().mockResolvedValue(platform),
        create: jest.fn().mockResolvedValue(platform),
        update: jest.fn().mockResolvedValue(platform)
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({
          id: 'parameter-id',
          updatedAt: new Date('2026-06-18T01:00:00.000Z')
        })
      },
      ...prismaOverrides
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({})
    } as unknown as AuditLogsService;
    const fieldEncryptionService = {
      encrypt: jest.fn().mockReturnValue('encrypted-token')
    } as unknown as FieldEncryptionService;

    return {
      service: new SourcePlatformsService(prisma, auditLogsService, fieldEncryptionService),
      prisma,
      auditLogsService,
      fieldEncryptionService
    };
  }

  it('requires source platform name', async () => {
    const { service } = createService();

    await expect(service.create({ name: '' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('saves external delivery adapter with encrypted token', async () => {
    const { service, prisma, fieldEncryptionService, auditLogsService } = createService();

    const result = await service.saveDeliveryAdapter('22222222-2222-4222-8222-222222222222', {
      endpointUrl: 'https://adapter.example.com/deliver',
      authMode: 'bearer',
      accessToken: 'secret-token-1234',
      retryMaxAttempts: 3,
      retryDelayMs: 1500,
      rateLimitMaxPerMinute: 60
    });

    expect(result.configured).toBe(true);
    expect(result.accessTokenTail).toBe('1234');
    expect(result.retryMaxAttempts).toBe(3);
    expect(result.retryDelayMs).toBe(1500);
    expect(result.rateLimitMaxPerMinute).toBe(60);
    expect(fieldEncryptionService.encrypt).toHaveBeenCalledWith('secret-token-1234');
    expect(prisma.systemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'code_delivery_adapter_22222222-2222-4222-8222-222222222222' },
        update: expect.objectContaining({
          group: 'code_delivery_adapter',
          value: expect.objectContaining({
            endpointUrl: 'https://adapter.example.com/deliver',
            accessTokenEncrypted: 'encrypted-token',
            accessTokenTail: '1234',
            retryMaxAttempts: 3,
            retryDelayMs: 1500,
            rateLimitMaxPerMinute: 60
          })
        })
      })
    );
    expect(JSON.stringify((auditLogsService.create as jest.Mock).mock.calls[0][0])).not.toContain(
      'secret-token-1234'
    );
  });

  it('rejects unsafe external delivery adapter retry values', async () => {
    const { service } = createService();

    await expect(
      service.saveDeliveryAdapter('22222222-2222-4222-8222-222222222222', {
        endpointUrl: 'https://adapter.example.com/deliver',
        authMode: 'none',
        retryMaxAttempts: 6
      })
    ).rejects.toThrow('retryMaxAttempts must be an integer between 1 and 5');
  });

  it('rejects unsafe external delivery adapter rate limit values', async () => {
    const { service } = createService();

    await expect(
      service.saveDeliveryAdapter('22222222-2222-4222-8222-222222222222', {
        endpointUrl: 'https://adapter.example.com/deliver',
        authMode: 'none',
        rateLimitMaxPerMinute: 601
      })
    ).rejects.toThrow('rateLimitMaxPerMinute must be an integer between 0 and 600');
  });
});
