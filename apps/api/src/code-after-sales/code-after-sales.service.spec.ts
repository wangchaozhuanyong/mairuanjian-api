import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { CodeAfterSalesService } from './code-after-sales.service';

describe('CodeAfterSalesService', () => {
  const orderId = '11111111-1111-4111-8111-111111111111';
  const platformId = '22222222-2222-4222-8222-222222222222';
  const serviceId = '33333333-3333-4333-8333-333333333333';
  const originalCodeId = '44444444-4444-4444-8444-444444444444';
  const newCodeId = '55555555-5555-4555-8555-555555555555';
  const afterSaleId = '66666666-6666-4666-8666-666666666666';

  const orderBase = {
    id: orderId,
    platformId,
    externalOrderNo: 'CODE-ORDER-1',
    buyerId: 'buyer-1',
    itemId: 'item-1',
    skuId: 'sku-1',
    itemTitle: '100元兑换码',
    skuName: '100元',
    quantity: 1,
    deliveryStatus: 'delivered',
    refundStatus: 'none',
    paidAmount: new Prisma.Decimal('120'),
    platformFee: new Prisma.Decimal('2'),
    costAmount: new Prisma.Decimal('90'),
    profitAmount: new Prisma.Decimal('28'),
    platform: {
      id: platformId,
      name: '微信渠道'
    },
    service: {
      id: serviceId,
      name: '充值卡100',
      faceValue: new Prisma.Decimal('100'),
      status: 'enabled'
    }
  };

  const originalCode = {
    id: originalCodeId,
    serviceId,
    codeTail: '0001',
    faceValue: new Prisma.Decimal('100'),
    cost: new Prisma.Decimal('90'),
    status: 'delivered'
  };

  const reissueCode = {
    id: newCodeId,
    serviceId,
    codeEncrypted: 'encrypted-code',
    codeTail: '0002',
    faceValue: new Prisma.Decimal('100'),
    cost: new Prisma.Decimal('91'),
    status: 'unsold'
  };

  const afterSaleBase = {
    id: afterSaleId,
    orderId,
    originalCodeId,
    newCodeId: null,
    reason: '客户反馈兑换失败',
    status: 'pending',
    handledByUserId: null,
    createdAt: new Date('2026-06-18T00:00:00.000Z'),
    completedAt: null,
    order: orderBase,
    originalCode,
    newCode: null,
    handledBy: null
  };

  function createService(prismaOverrides?: Partial<PrismaService>) {
    const prisma = {
      codeAfterSale: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn().mockResolvedValue(afterSaleBase),
        create: jest.fn().mockResolvedValue(afterSaleBase),
        update: jest.fn().mockResolvedValue(afterSaleBase)
      },
      redeemCode: {
        findFirst: jest.fn().mockResolvedValue(reissueCode),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      codeDeliveryLog: {
        create: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 })
      },
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValue({
          ...orderBase,
          deliveredCodes: [originalCode]
        }),
        update: jest.fn()
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue(null)
      },
      platformSyncLog: {
        create: jest.fn().mockResolvedValue({}),
        count: jest.fn().mockResolvedValue(0)
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          redeemCode: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 })
          },
          codeAfterSale: {
            create: jest.fn().mockResolvedValue(afterSaleBase),
            update: jest.fn().mockResolvedValue({
              ...afterSaleBase,
              newCodeId
            })
          },
          codeDeliveryLog: {
            create: jest.fn(),
            updateMany: jest.fn().mockResolvedValue({ count: 1 })
          },
          codePlatformOrder: {
            update: jest.fn()
          }
        })
      ),
      ...prismaOverrides
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({})
    } as unknown as AuditLogsService;
    const fieldEncryptionService = {
      decrypt: jest.fn().mockReturnValue('FULL-CODE-0002')
    } as unknown as FieldEncryptionService;

    return {
      service: new CodeAfterSalesService(prisma, auditLogsService, fieldEncryptionService),
      prisma,
      auditLogsService,
      fieldEncryptionService
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates an after-sale record and marks original delivered code as after_sale', async () => {
    const txRedeemCode = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const txAfterSale = {
      create: jest.fn().mockResolvedValue(afterSaleBase)
    };
    const { service, auditLogsService } = createService({
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          redeemCode: txRedeemCode,
          codeAfterSale: txAfterSale
        })
      )
    } as unknown as Partial<PrismaService>);

    const result = await service.create(
      {
        orderId,
        reason: '客户反馈兑换失败'
      },
      {
        id: '77777777-7777-4777-8777-777777777777',
        username: 'admin',
        displayName: '管理员',
        roles: ['admin'],
        permissions: []
      }
    );

    expect(result.originalCode.codeTail).toBe('0001');
    expect(txRedeemCode.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: originalCodeId,
          deliveredOrderId: orderId,
          status: 'delivered'
        },
        data: {
          status: 'after_sale'
        }
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'code_after_sale.create'
      })
    );
  });

  it('applies whitelisted list sorting', async () => {
    const { service, prisma } = createService({
      codeAfterSale: {
        findMany: jest.fn().mockReturnValue([]),
        count: jest.fn().mockReturnValue(0)
      },
      $transaction: jest.fn().mockResolvedValue([[], 0])
    } as unknown as Partial<PrismaService>);

    await service.list({
      page: '1',
      pageSize: '20',
      sortBy: 'status',
      sortOrder: 'asc'
    });

    expect(prisma.codeAfterSale.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }]
      })
    );
    expect(prisma.codeAfterSale.count).toHaveBeenCalled();
  });

  it('reissues an unsold code, writes pending delivery log, and increases order cost', async () => {
    const afterSaleAfterReissue = {
      ...afterSaleBase,
      newCodeId,
      newCode: {
        ...reissueCode,
        codeEncrypted: undefined,
        status: 'reissued'
      }
    };
    const txRedeemCode = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const txAfterSale = {
      update: jest.fn().mockResolvedValue(afterSaleAfterReissue)
    };
    const txDeliveryLog = {
      create: jest.fn()
    };
    const txOrder = {
      update: jest.fn()
    };
    const { service, prisma, fieldEncryptionService } = createService({
      codeAfterSale: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(afterSaleBase)
          .mockResolvedValueOnce(afterSaleAfterReissue)
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          redeemCode: txRedeemCode,
          codeAfterSale: txAfterSale,
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);

    const result = await service.reissue(afterSaleId, {
      deliveryMethod: 'manual'
    });

    expect(result.codeTail).toBe('0002');
    expect(result.deliveryContent).toContain('FULL-CODE-0002');
    expect(fieldEncryptionService.decrypt).toHaveBeenCalledWith('encrypted-code');
    expect(prisma.redeemCode.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          serviceId,
          faceValue: new Prisma.Decimal('100'),
          status: 'unsold'
        })
      })
    );
    expect(txRedeemCode.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: newCodeId,
          status: 'unsold'
        },
        data: expect.objectContaining({
          status: 'reissued',
          deliveredOrderId: orderId,
          deliveredPlatformId: platformId
        })
      })
    );
    expect(txDeliveryLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          orderId,
          codeId: newCodeId,
          deliveryStatus: 'pending',
          paidAmount: new Prisma.Decimal(0),
          profit: new Prisma.Decimal(-91)
        })
      })
    );
    expect(txOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: orderId },
        data: {
          costAmount: new Prisma.Decimal('181'),
          profitAmount: new Prisma.Decimal('-63')
        }
      })
    );
  });

  it('rejects completing after-sale without explicit manual delivery confirmation', async () => {
    const afterSaleWithNewCode = {
      ...afterSaleBase,
      newCodeId,
      newCode: {
        ...reissueCode,
        codeEncrypted: undefined,
        status: 'reissued'
      }
    };
    const txAfterSale = {
      update: jest.fn()
    };
    const txDeliveryLog = {
      updateMany: jest.fn()
    };
    const { service } = createService({
      codeAfterSale: {
        findUnique: jest.fn().mockResolvedValue(afterSaleWithNewCode)
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          codeAfterSale: txAfterSale,
          codeDeliveryLog: txDeliveryLog
        })
      )
    } as unknown as Partial<PrismaService>);

    await expect(
      service.complete(
        afterSaleId,
        {},
        {
          id: '77777777-7777-4777-8777-777777777777',
          username: 'admin',
          displayName: '管理员',
          roles: ['admin'],
          permissions: []
        }
      )
    ).rejects.toThrow('confirmManualDelivery=true');
    expect(txAfterSale.update).not.toHaveBeenCalled();
    expect(txDeliveryLog.updateMany).not.toHaveBeenCalled();
  });

  it('completes after-sale by explicit manual confirmation and only then marks pending reissue delivery log as success', async () => {
    const afterSaleWithNewCode = {
      ...afterSaleBase,
      newCodeId,
      newCode: {
        ...reissueCode,
        codeEncrypted: undefined,
        status: 'reissued'
      }
    };
    const completedAfterSale = {
      ...afterSaleWithNewCode,
      status: 'completed',
      completedAt: new Date('2026-06-18T01:00:00.000Z')
    };
    const txAfterSale = {
      update: jest.fn().mockResolvedValue(completedAfterSale)
    };
    const txDeliveryLog = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const { service, auditLogsService } = createService({
      codeAfterSale: {
        findUnique: jest.fn().mockResolvedValue(afterSaleWithNewCode)
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          codeAfterSale: txAfterSale,
          codeDeliveryLog: txDeliveryLog
        })
      )
    } as unknown as Partial<PrismaService>);

    const result = await service.complete(
      afterSaleId,
      {
        confirmManualDelivery: true,
        deliveryEvidenceNote: '已通过人工客服发出'
      },
      {
        id: '77777777-7777-4777-8777-777777777777',
        username: 'admin',
        displayName: '管理员',
        roles: ['admin'],
        permissions: []
      }
    );

    expect(result.status).toBe('completed');
    expect(txDeliveryLog.updateMany).toHaveBeenCalledWith({
      where: {
        orderId,
        codeId: newCodeId,
        deliveryStatus: 'pending'
      },
      data: {
        deliveryStatus: 'success',
        errorMessage: null
      }
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'code_after_sale.complete',
        afterData: expect.objectContaining({
          completionSource: 'manual_operator_confirmation',
          confirmManualDelivery: true,
          externalRequestSent: false,
          deliveryEvidenceNote: '已通过人工客服发出'
        })
      })
    );
  });

  it('externally delivers a reissued code and only completes after real platform success', async () => {
    const afterSaleWithEncryptedNewCode = {
      ...afterSaleBase,
      newCodeId,
      newCode: {
        ...reissueCode,
        status: 'reissued'
      }
    };
    const completedAfterSale = {
      ...afterSaleWithEncryptedNewCode,
      status: 'completed',
      completedAt: new Date('2026-06-18T01:00:00.000Z'),
      newCode: {
        ...reissueCode,
        codeEncrypted: undefined,
        status: 'reissued'
      }
    };
    const txAfterSale = {
      update: jest.fn().mockResolvedValue(completedAfterSale)
    };
    const txDeliveryLog = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService({
      codeAfterSale: {
        findUnique: jest.fn().mockResolvedValue(afterSaleWithEncryptedNewCode)
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue({
          value: {
            endpointUrl: 'https://adapter.vendor.test/deliver',
            authMode: 'bearer',
            accessTokenEncrypted: 'encrypted-delivery-token',
            accessTokenTail: '1234'
          }
        })
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          codeAfterSale: txAfterSale,
          codeDeliveryLog: txDeliveryLog
        })
      )
    } as unknown as Partial<PrismaService>);
    const decryptMock = fieldEncryptionService.decrypt as jest.Mock;
    decryptMock.mockImplementation((value: string | null | undefined) =>
      value === 'encrypted-delivery-token' ? 'delivery-token-1234' : 'FULL-CODE-0002'
    );
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, message: 'reissued' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );

    const result = await service.deliverExternal(afterSaleId, { reason: 'unit-test' });

    expect(result.status).toBe('completed');
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://adapter.vendor.test/deliver',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: 'Bearer delivery-token-1234'
        }),
        body: expect.stringContaining('FULL-CODE-0002')
      })
    );
    expect(txDeliveryLog.updateMany).toHaveBeenCalledWith({
      where: {
        orderId,
        codeId: newCodeId,
        deliveryStatus: { in: ['pending', 'failed'] }
      },
      data: {
        deliveryStatus: 'success',
        errorMessage: null
      }
    });
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: platformId,
          syncType: 'code_after_sale_reissue_external',
          status: 'success',
          metadata: expect.objectContaining({
            action: 'code_after_sale_reissue_external',
            afterSaleId,
            requestBlockedBeforeHttp: false
          })
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'code_after_sale.reissue_external'
      })
    );
  });

  it('does not complete after-sale when external reissue delivery lacks success evidence', async () => {
    const afterSaleWithEncryptedNewCode = {
      ...afterSaleBase,
      newCodeId,
      newCode: {
        ...reissueCode,
        status: 'reissued'
      }
    };
    const { service, prisma } = createService({
      codeAfterSale: {
        findUnique: jest.fn().mockResolvedValue(afterSaleWithEncryptedNewCode)
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue({
          value: {
            endpointUrl: 'https://adapter.vendor.test/deliver',
            authMode: 'bearer',
            accessTokenEncrypted: 'encrypted-delivery-token',
            accessTokenTail: '1234'
          }
        })
      }
    } as unknown as Partial<PrismaService>);
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'accepted but no receipt' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );

    await expect(service.deliverExternal(afterSaleId, { reason: 'unit-test' })).rejects.toThrow(
      'External delivery endpoint missing success evidence'
    );

    expect(prisma.codeDeliveryLog.updateMany).toHaveBeenCalledWith({
      where: {
        orderId,
        codeId: newCodeId,
        deliveryStatus: { in: ['pending', 'failed'] }
      },
      data: {
        deliveryStatus: 'failed',
        errorMessage: 'External delivery endpoint missing success evidence'
      }
    });
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_after_sale_reissue_external',
          status: 'failed',
          errorMessage: 'External delivery endpoint missing success evidence'
        })
      })
    );
  });

  it('blocks placeholder external reissue delivery before decrypting the full code', async () => {
    const afterSaleWithEncryptedNewCode = {
      ...afterSaleBase,
      newCodeId,
      newCode: {
        ...reissueCode,
        status: 'reissued'
      }
    };
    const { service, prisma, fieldEncryptionService } = createService({
      codeAfterSale: {
        findUnique: jest.fn().mockResolvedValue(afterSaleWithEncryptedNewCode)
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue({
          value: {
            endpointUrl: 'https://adapter.example.com/deliver',
            authMode: 'bearer',
            accessTokenEncrypted: 'encrypted-delivery-token',
            accessTokenTail: '1234'
          }
        })
      }
    } as unknown as Partial<PrismaService>);
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('placeholder endpoint should not be called'));

    await expect(service.deliverExternal(afterSaleId, { reason: 'unit-test' })).rejects.toThrow(
      '示例占位 URL'
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(fieldEncryptionService.decrypt).not.toHaveBeenCalledWith('encrypted-code');
    expect(prisma.codeDeliveryLog.updateMany).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_after_sale_reissue_external',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('示例占位 URL'),
          metadata: expect.objectContaining({
            requestBlockedBeforeHttp: true
          })
        })
      })
    );
  });

  it('blocks rate-limited external reissue delivery before decrypting the full code', async () => {
    const afterSaleWithEncryptedNewCode = {
      ...afterSaleBase,
      newCodeId,
      newCode: {
        ...reissueCode,
        status: 'reissued'
      }
    };
    const txExecuteRaw = jest.fn().mockResolvedValue(0);
    const txSystemParameter = {
      findUnique: jest.fn().mockResolvedValue({
        value: {
          windowStartedAt: new Date().toISOString(),
          reservedCount: 1
        }
      }),
      upsert: jest.fn()
    };
    const { service, prisma, fieldEncryptionService } = createService({
      codeAfterSale: {
        findUnique: jest.fn().mockResolvedValue(afterSaleWithEncryptedNewCode)
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue({
          value: {
            endpointUrl: 'https://adapter.vendor.test/deliver',
            authMode: 'bearer',
            accessTokenEncrypted: 'encrypted-delivery-token',
            accessTokenTail: '1234',
            rateLimitMaxPerMinute: 1
          }
        })
      },
      platformSyncLog: {
        create: jest.fn().mockResolvedValue({})
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          $executeRaw: txExecuteRaw,
          systemParameter: txSystemParameter
        })
      )
    } as unknown as Partial<PrismaService>);
    const decryptMock = fieldEncryptionService.decrypt as jest.Mock;
    decryptMock.mockImplementation((value: string | null | undefined) =>
      value === 'encrypted-delivery-token' ? 'delivery-token-1234' : 'FULL-CODE-0002'
    );
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('rate-limited endpoint should not be called'));

    await expect(service.deliverExternal(afterSaleId, { reason: 'unit-test' })).rejects.toThrow(
      '平台限流'
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(fieldEncryptionService.decrypt).not.toHaveBeenCalledWith('encrypted-code');
    expect(prisma.codeDeliveryLog.updateMany).not.toHaveBeenCalled();
    expect(txExecuteRaw).toHaveBeenCalled();
    expect(txSystemParameter.findUnique).toHaveBeenCalledWith({
      where: { key: `code_delivery_rate_limit_${platformId}` }
    });
    expect(txSystemParameter.upsert).not.toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_after_sale_reissue_external',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('平台限流'),
          metadata: expect.objectContaining({
            reason: 'code_delivery_rate_limited',
            requestBlockedBeforeHttp: true,
            externalRequestSent: false,
            rateLimitMaxPerMinute: 1,
            rateLimitRecentRequestCount: 1
          })
        })
      })
    );
  });

  it('rejects duplicate reissue when after-sale already has a new code', async () => {
    const { service } = createService({
      codeAfterSale: {
        findUnique: jest.fn().mockResolvedValue({
          ...afterSaleBase,
          newCodeId,
          newCode: {
            ...reissueCode,
            codeEncrypted: undefined,
            status: 'reissued'
          }
        })
      }
    } as unknown as Partial<PrismaService>);

    await expect(service.reissue(afterSaleId, {})).rejects.toThrow(ConflictException);
  });
});
