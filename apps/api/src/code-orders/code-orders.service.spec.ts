import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CodeOrdersService } from './code-orders.service';

describe('CodeOrdersService', () => {
  const orderBase = {
    id: 'order-id',
    platformId: '22222222-2222-4222-8222-222222222222',
    externalOrderNo: 'MANUAL-1',
    buyerId: 'buyer-1',
    buyerNameMasked: '买家***',
    itemId: 'item-1',
    skuId: '',
    itemTitle: '100元兑换码',
    skuName: '100元',
    serviceId: '11111111-1111-4111-8111-111111111111',
    faceValue: new Prisma.Decimal('100'),
    quantity: 1,
    paidAmount: new Prisma.Decimal('120'),
    platformFee: new Prisma.Decimal('2'),
    costAmount: new Prisma.Decimal('0'),
    profitAmount: new Prisma.Decimal('118'),
    orderStatus: 'paid',
    deliveryStatus: 'pending',
    refundStatus: 'none',
    paidAt: new Date('2026-06-18T00:00:00.000Z'),
    deliveredAt: null,
    createdAt: new Date('2026-06-18T00:00:00.000Z'),
    updatedAt: new Date('2026-06-18T00:00:00.000Z'),
    platform: {
      id: '22222222-2222-4222-8222-222222222222',
      name: '微信渠道',
      status: 'active'
    },
    service: {
      id: '11111111-1111-4111-8111-111111111111',
      name: '充值卡100',
      faceValue: new Prisma.Decimal('100'),
      defaultCost: new Prisma.Decimal('90'),
      deliveryMode: 'semi_auto',
      status: 'enabled'
    },
    lockedCodes: [],
    deliveredCodes: []
  };

  function createService(prismaOverrides?: Partial<PrismaService>) {
    const prisma = {
      sourcePlatform: {
        findFirst: jest.fn().mockResolvedValue({ id: '22222222-2222-4222-8222-222222222222' })
      },
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(orderBase),
        update: jest.fn().mockResolvedValue(orderBase),
        findMany: jest.fn(),
        count: jest.fn()
      },
      codeDeliveryLog: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        count: jest.fn()
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue(null)
      },
      platformSyncLog: {
        create: jest.fn().mockResolvedValue({}),
        count: jest.fn().mockResolvedValue(0)
      },
      codePlatformMapping: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'mapping-id',
            platformId: '22222222-2222-4222-8222-222222222222',
            platformItemId: 'item-1',
            platformSkuId: '',
            skuKeyword: '100元',
            serviceId: '11111111-1111-4111-8111-111111111111',
            faceValue: new Prisma.Decimal('100'),
            quantity: 1,
            enabled: true,
            createdAt: new Date('2026-06-18T00:00:00.000Z'),
            updatedAt: new Date('2026-06-18T00:00:00.000Z'),
            service: orderBase.service
          }
        ])
      },
      codeService: {
        findFirst: jest.fn().mockResolvedValue(orderBase.service),
        findUnique: jest.fn().mockResolvedValue(orderBase.service)
      },
      redeemCode: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'code-id',
            codeTail: '0001',
            cost: new Prisma.Decimal('90'),
            faceValue: new Prisma.Decimal('100')
          }
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(10)
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          redeemCode: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 })
          },
          codePlatformOrder: {
            update: jest.fn().mockResolvedValue(orderBase)
          }
        })
      ),
      ...prismaOverrides
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({})
    } as unknown as AuditLogsService;
    const fieldEncryptionService = {
      decrypt: jest.fn((value?: string | null) =>
        value === 'encrypted-delivery-token' ? 'delivery-token-1234' : 'FULL-CODE-0001'
      )
    } as unknown as FieldEncryptionService;
    const notificationsService = {
      triggerEvent: jest.fn().mockResolvedValue({})
    } as unknown as NotificationsService;

    return {
      service: new CodeOrdersService(
        prisma,
        auditLogsService,
        fieldEncryptionService,
        notificationsService
      ),
      prisma,
      auditLogsService,
      fieldEncryptionService,
      notificationsService
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates a manual order and resolves code service from platform mapping', async () => {
    const { service, prisma, auditLogsService } = createService();

    const result = await service.createManual(
      {
        platformId: '22222222-2222-4222-8222-222222222222',
        externalOrderNo: 'MANUAL-1',
        itemId: 'item-1',
        skuName: '100元',
        paidAmount: '120',
        platformFee: '2'
      },
      {
        id: 'user-id',
        username: 'admin',
        displayName: '管理员',
        roles: ['admin'],
        permissions: []
      }
    );

    expect(result.serviceId).toBe('11111111-1111-4111-8111-111111111111');
    expect(result.faceValue).toBe('100');
    expect(prisma.codePlatformOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          serviceId: '11111111-1111-4111-8111-111111111111',
          faceValue: '100',
          profitAmount: '118'
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'code_order.manual_create',
        objectType: 'code_platform_order'
      })
    );
  });

  it('applies whitelisted list sorting', async () => {
    const { service, prisma } = createService({
      codePlatformOrder: {
        findMany: jest.fn().mockReturnValue([]),
        count: jest.fn().mockReturnValue(0)
      },
      $transaction: jest.fn().mockResolvedValue([[], 0])
    } as unknown as Partial<PrismaService>);

    await service.list({
      page: '1',
      pageSize: '20',
      sortBy: 'profitAmount',
      sortOrder: 'asc'
    });

    expect(prisma.codePlatformOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ profitAmount: 'asc' }, { createdAt: 'desc' }]
      })
    );
    expect(prisma.codePlatformOrder.count).toHaveBeenCalled();
  });

  it('lists delivered code orders for after-sale option pickers', async () => {
    const deliveredOrder = {
      ...orderBase,
      deliveryStatus: 'delivered',
      deliveredAt: new Date('2026-06-18T01:00:00.000Z'),
      deliveredCodes: [
        {
          id: 'delivered-code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'delivered'
        }
      ]
    };
    const findMany = jest.fn().mockResolvedValue([deliveredOrder]);
    const count = jest.fn().mockResolvedValue(1);
    const { service } = createService({
      codePlatformOrder: {
        findMany,
        count
      }
    } as unknown as Partial<PrismaService>);

    const result = await service.listAfterSaleOrderOptions({
      page: '1',
      pageSize: '20',
      keyword: 'MANUAL'
    });

    expect(result.total).toBe(1);
    expect(result.items[0]).toEqual(
      expect.objectContaining({
        id: deliveredOrder.id,
        externalOrderNo: deliveredOrder.externalOrderNo,
        deliveryStatus: 'delivered',
        deliveredCodeCount: 1
      })
    );
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deliveryStatus: 'delivered',
          OR: expect.any(Array)
        }),
        orderBy: [{ deliveredAt: 'desc' }, { createdAt: 'desc' }]
      })
    );
    expect(count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deliveryStatus: 'delivered'
        })
      })
    );
  });

  it('locks unsold redeem code for a matched order and calculates profit', async () => {
    const orderAfterLock = {
      ...orderBase,
      costAmount: new Prisma.Decimal('90'),
      profitAmount: new Prisma.Decimal('28'),
      lockedCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ]
    };
    const txRedeemCode = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const txOrder = {
      update: jest.fn().mockResolvedValue(orderAfterLock)
    };
    const { service, prisma } = createService({
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValueOnce(orderBase).mockResolvedValueOnce(orderAfterLock)
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          redeemCode: txRedeemCode,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);

    const result = await service.matchAndLock('order-id');

    expect(result.lockedCodeCount).toBe(1);
    expect(result.costAmount).toBe('90');
    expect(result.profitAmount).toBe('28');
    expect(txRedeemCode.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'code-id',
          status: 'unsold'
        },
        data: {
          status: 'locked',
          lockedOrderId: 'order-id'
        }
      })
    );
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('auto-delivers a matched order through the external adapter after locking codes', async () => {
    const autoService = {
      ...orderBase.service,
      deliveryMode: 'auto'
    };
    const autoOrder = {
      ...orderBase,
      service: autoService
    };
    const orderAfterLock = {
      ...autoOrder,
      costAmount: new Prisma.Decimal('90'),
      profitAmount: new Prisma.Decimal('28'),
      lockedCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ]
    };
    const lockedEncryptedOrder = {
      ...orderAfterLock,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const deliveredOrder = {
      ...autoOrder,
      deliveryStatus: 'delivered',
      deliveredAt: new Date('2026-06-18T01:00:00.000Z'),
      costAmount: new Prisma.Decimal('90'),
      profitAmount: new Prisma.Decimal('28'),
      lockedCodes: [],
      deliveredCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'delivered'
        }
      ]
    };
    const txRedeemCode = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const txDeliveryLog = {
      create: jest.fn().mockResolvedValue({})
    };
    const txOrder = {
      update: jest.fn().mockResolvedValueOnce(orderAfterLock).mockResolvedValueOnce(deliveredOrder)
    };
    const { service, prisma } = createService({
      codePlatformOrder: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(autoOrder)
          .mockResolvedValueOnce(orderAfterLock)
          .mockResolvedValueOnce(lockedEncryptedOrder)
          .mockResolvedValueOnce(lockedEncryptedOrder)
          .mockResolvedValueOnce(deliveredOrder)
      },
      codeService: {
        findFirst: jest.fn().mockResolvedValue(autoService),
        findUnique: jest.fn().mockResolvedValue(autoService)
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
          redeemCode: txRedeemCode,
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, message: 'delivered' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );

    const result = await service.matchAndLock('order-id');

    expect(result.deliveryStatus).toBe('delivered');
    expect(result.deliveredCodeCount).toBe(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://adapter.vendor.test/deliver',
      expect.objectContaining({ method: 'POST' })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_delivery_external',
          status: 'success',
          metadata: expect.objectContaining({
            reason: 'auto_delivery_after_lock'
          })
        })
      })
    );
    expect(txDeliveryLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          deliveryStatus: 'success',
          deliveryMethod: 'eticket'
        })
      })
    );
  });

  it('marks auto-delivery as failed when the matched order has no real external adapter', async () => {
    const autoService = {
      ...orderBase.service,
      deliveryMode: 'auto'
    };
    const autoOrder = {
      ...orderBase,
      service: autoService
    };
    const orderAfterLock = {
      ...autoOrder,
      costAmount: new Prisma.Decimal('90'),
      profitAmount: new Prisma.Decimal('28'),
      lockedCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ]
    };
    const lockedEncryptedOrder = {
      ...orderAfterLock,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const failedOrder = {
      ...orderAfterLock,
      deliveryStatus: 'failed'
    };
    const txRedeemCode = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const txOrder = {
      update: jest.fn().mockResolvedValue(orderAfterLock)
    };
    const { service, prisma, auditLogsService, notificationsService } = createService({
      codePlatformOrder: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(autoOrder)
          .mockResolvedValueOnce(orderAfterLock)
          .mockResolvedValueOnce(lockedEncryptedOrder)
          .mockResolvedValueOnce(orderAfterLock),
        update: jest.fn().mockResolvedValue(failedOrder)
      },
      codeService: {
        findFirst: jest.fn().mockResolvedValue(autoService),
        findUnique: jest.fn().mockResolvedValue(autoService)
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue(null)
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          redeemCode: txRedeemCode,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('adapter should not be called'));

    const result = await service.matchAndLock('order-id');

    expect(result.deliveryStatus).toBe('failed');
    expect(result.deliveredCodeCount).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(prisma.codePlatformOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          deliveryStatus: 'failed'
        }
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'code_order.auto_delivery_failed',
        afterData: expect.objectContaining({
          deliveryStatus: 'failed',
          errorMessage: 'External delivery endpoint is not configured for this platform'
        })
      })
    );
    expect(notificationsService.triggerEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCode: 'code.delivery.failed'
      })
    );
  });

  it('rejects locking when the selected redeem code is no longer unsold', async () => {
    const txRedeemCode = {
      updateMany: jest.fn().mockResolvedValue({ count: 0 })
    };
    const { service } = createService({
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValue(orderBase)
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          redeemCode: txRedeemCode,
          codePlatformOrder: {
            update: jest.fn()
          }
        })
      )
    } as unknown as Partial<PrismaService>);

    await expect(service.matchAndLock('order-id')).rejects.toThrow(ConflictException);
  });

  it('confirms delivery, records delivery log, and prevents code reuse by status check', async () => {
    const lockedOrder = {
      ...orderBase,
      lockedCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ]
    };
    const deliveredOrder = {
      ...lockedOrder,
      deliveryStatus: 'delivered',
      deliveredAt: new Date('2026-06-18T01:00:00.000Z'),
      costAmount: new Prisma.Decimal('90'),
      profitAmount: new Prisma.Decimal('28'),
      lockedCodes: [],
      deliveredCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'delivered'
        }
      ]
    };
    const txRedeemCode = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 })
    };
    const txDeliveryLog = {
      create: jest.fn().mockResolvedValue({})
    };
    const txOrder = {
      update: jest.fn().mockResolvedValue(deliveredOrder)
    };
    const { service, auditLogsService } = createService({
      codePlatformOrder: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(lockedOrder)
          .mockResolvedValueOnce(lockedOrder)
          .mockResolvedValueOnce(deliveredOrder)
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          redeemCode: txRedeemCode,
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);

    await expect(
      service.confirmDelivery(
        'order-id',
        {
          deliveryMethod: 'manual',
          deliveryContent: 'FULL-CODE-0001'
        },
        {
          id: 'user-id',
          username: 'admin',
          displayName: '管理员',
          roles: ['admin'],
          permissions: []
        }
      )
    ).rejects.toThrow('confirmManualDelivery=true');
    expect(txRedeemCode.updateMany).not.toHaveBeenCalled();
    expect(txDeliveryLog.create).not.toHaveBeenCalled();
    expect(txOrder.update).not.toHaveBeenCalled();

    const result = await service.confirmDelivery(
      'order-id',
      {
        deliveryMethod: 'manual',
        deliveryContent: 'FULL-CODE-0001',
        confirmManualDelivery: true,
        deliveryEvidenceNote: '已通过人工客服发出'
      },
      {
        id: 'user-id',
        username: 'admin',
        displayName: '管理员',
        roles: ['admin'],
        permissions: []
      }
    );

    expect(result.deliveryStatus).toBe('delivered');
    expect(result.deliveredCodeCount).toBe(1);
    expect(txRedeemCode.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'code-id',
          status: 'locked',
          lockedOrderId: 'order-id'
        },
        data: expect.objectContaining({
          status: 'delivered',
          deliveredOrderId: 'order-id',
          deliveredPlatformId: orderBase.platformId
        })
      })
    );
    expect(txDeliveryLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          orderId: 'order-id',
          codeId: 'code-id',
          deliveryMethod: 'manual',
          deliveryContentSnapshot: 'FULL-CODE-0001',
          deliveryStatus: 'success',
          paidAmount: new Prisma.Decimal('120'),
          profit: new Prisma.Decimal('28')
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'code_order.deliver',
        afterData: expect.objectContaining({
          deliveryContentLength: 14,
          completionSource: 'manual_operator_confirmation',
          confirmManualDelivery: true,
          externalRequestSent: false,
          deliveryEvidenceNote: '已通过人工客服发出'
        })
      })
    );
  });

  it('rejects duplicate delivery for an already delivered order', async () => {
    const deliveredOrder = {
      ...orderBase,
      deliveryStatus: 'delivered',
      lockedCodes: [],
      deliveredCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'delivered'
        }
      ]
    };
    const { service } = createService({
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValue(deliveredOrder)
      }
    } as unknown as Partial<PrismaService>);

    await expect(
      service.confirmDelivery('order-id', {
        deliveryMethod: 'manual',
        deliveryContent: 'FULL-CODE-0001'
      })
    ).rejects.toThrow(ConflictException);
  });

  it('delivers through external platform adapter only after a successful HTTP response', async () => {
    const lockedOrder = {
      ...orderBase,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const deliveredOrder = {
      ...orderBase,
      deliveryStatus: 'delivered',
      deliveredAt: new Date('2026-06-18T01:00:00.000Z'),
      lockedCodes: [],
      deliveredCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'delivered'
        }
      ]
    };
    const txDeliveryLog = { create: jest.fn().mockResolvedValue({}) };
    const { service, prisma } = createService({
      codePlatformOrder: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(lockedOrder)
          .mockResolvedValueOnce(lockedOrder)
          .mockResolvedValueOnce(deliveredOrder)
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
          redeemCode: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 })
          },
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: {
            update: jest.fn().mockResolvedValue(deliveredOrder)
          }
        })
      )
    } as unknown as Partial<PrismaService>);
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, message: 'delivered' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );

    const result = await service.deliverExternal('order-id', { reason: 'unit-test' });

    expect(result.deliveryStatus).toBe('delivered');
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://adapter.vendor.test/deliver',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: 'Bearer delivery-token-1234'
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platform: orderBase.platformId,
          syncType: 'code_delivery_external',
          status: 'success'
        })
      })
    );
    expect(txDeliveryLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          deliveryStatus: 'success',
          deliveryMethod: 'eticket'
        })
      })
    );
  });

  it('retries transient external delivery failures and only confirms after a real success receipt', async () => {
    const lockedOrder = {
      ...orderBase,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const deliveredOrder = {
      ...lockedOrder,
      deliveryStatus: 'delivered',
      deliveredCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'delivered'
        }
      ]
    };
    const txDeliveryLog = { create: jest.fn().mockResolvedValue({}) };
    const { service, prisma } = createService({
      codePlatformOrder: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(lockedOrder)
          .mockResolvedValueOnce(lockedOrder)
          .mockResolvedValueOnce(deliveredOrder)
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue({
          value: {
            endpointUrl: 'https://adapter.vendor.test/deliver',
            authMode: 'bearer',
            accessTokenEncrypted: 'encrypted-delivery-token',
            accessTokenTail: '1234',
            retryMaxAttempts: 2,
            retryDelayMs: 0
          }
        })
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          redeemCode: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 })
          },
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: {
            update: jest.fn().mockResolvedValue(deliveredOrder)
          }
        })
      )
    } as unknown as Partial<PrismaService>);
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'temporary unavailable' }), {
          status: 502,
          headers: { 'content-type': 'application/json' }
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, message: 'delivered' }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
      );

    const result = await service.deliverExternal('order-id', { reason: 'unit-test' });

    expect(result.deliveryStatus).toBe('delivered');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_delivery_external',
          status: 'success',
          requestCount: 2,
          metadata: expect.objectContaining({
            retryMaxAttempts: 2,
            retryDelayMs: 0,
            requestAttempts: [
              expect.objectContaining({ attempt: 1, httpStatus: 502, success: false }),
              expect.objectContaining({ attempt: 2, httpStatus: 200, success: true })
            ]
          })
        })
      })
    );
    expect(txDeliveryLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          deliveryStatus: 'success',
          deliveryMethod: 'eticket'
        })
      })
    );
  });

  it('reserves a platform rate-limit slot before sending external delivery HTTP', async () => {
    const lockedOrder = {
      ...orderBase,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const deliveredOrder = {
      ...lockedOrder,
      deliveryStatus: 'delivered',
      deliveredCodes: [
        {
          id: 'code-id',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'delivered'
        }
      ]
    };
    const txSystemParameter = {
      findUnique: jest.fn().mockResolvedValue({
        value: {
          windowStartedAt: new Date().toISOString(),
          reservedCount: 1
        }
      }),
      upsert: jest.fn().mockResolvedValue({})
    };
    const txDeliveryLog = { create: jest.fn().mockResolvedValue({}) };
    const { service, prisma } = createService({
      codePlatformOrder: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(lockedOrder)
          .mockResolvedValueOnce(lockedOrder)
          .mockResolvedValueOnce(deliveredOrder)
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue({
          value: {
            endpointUrl: 'https://adapter.vendor.test/deliver',
            authMode: 'bearer',
            accessTokenEncrypted: 'encrypted-delivery-token',
            accessTokenTail: '1234',
            rateLimitMaxPerMinute: 2
          }
        })
      },
      $transaction: jest
        .fn()
        .mockImplementationOnce(async (callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            $executeRaw: jest.fn().mockResolvedValue(0),
            systemParameter: txSystemParameter
          })
        )
        .mockImplementationOnce(async (callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            redeemCode: {
              updateMany: jest.fn().mockResolvedValue({ count: 1 })
            },
            codeDeliveryLog: txDeliveryLog,
            codePlatformOrder: {
              update: jest.fn().mockResolvedValue(deliveredOrder)
            }
          })
        )
    } as unknown as Partial<PrismaService>);
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, message: 'delivered' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );

    const result = await service.deliverExternal('order-id', { reason: 'unit-test' });

    expect(result.deliveryStatus).toBe('delivered');
    expect(txSystemParameter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: `code_delivery_rate_limit_${orderBase.platformId}` },
        update: expect.objectContaining({
          group: 'code_delivery_rate_limit',
          value: expect.objectContaining({
            platformId: orderBase.platformId,
            reservedCount: 2,
            rateLimitMaxPerMinute: 2
          })
        })
      })
    );
    expect(txSystemParameter.upsert.mock.invocationCallOrder[0]).toBeLessThan(
      fetchSpy.mock.invocationCallOrder[0]
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_delivery_external',
          status: 'success',
          metadata: expect.objectContaining({
            rateLimitMaxPerMinute: 2,
            rateLimitRecentRequestCount: 2
          })
        })
      })
    );
  });

  it('does not retry deterministic external delivery business rejections', async () => {
    const lockedOrder = {
      ...orderBase,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const failedOrder = {
      ...lockedOrder,
      deliveryStatus: 'failed'
    };
    const txOrder = { update: jest.fn().mockResolvedValue(failedOrder) };
    const txDeliveryLog = { create: jest.fn().mockResolvedValue({}) };
    const { service, prisma } = createService({
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValueOnce(lockedOrder).mockResolvedValueOnce(failedOrder)
      },
      systemParameter: {
        findUnique: jest.fn().mockResolvedValue({
          value: {
            endpointUrl: 'https://adapter.vendor.test/deliver',
            authMode: 'bearer',
            accessTokenEncrypted: 'encrypted-delivery-token',
            accessTokenTail: '1234',
            retryMaxAttempts: 3,
            retryDelayMs: 0
          }
        })
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: false, code: '0', message: 'platform rejected' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );

    await expect(service.deliverExternal('order-id', { reason: 'unit-test' })).rejects.toThrow(
      'platform rejected'
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_delivery_external',
          status: 'failed',
          requestCount: 1,
          errorMessage: 'platform rejected',
          metadata: expect.objectContaining({
            retryMaxAttempts: 3,
            requestAttempts: [
              expect.objectContaining({ attempt: 1, httpStatus: 200, success: false })
            ]
          })
        })
      })
    );
  });

  it('does not mark delivered when the external delivery endpoint fails', async () => {
    const lockedOrder = {
      ...orderBase,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const failedOrder = {
      ...lockedOrder,
      deliveryStatus: 'failed'
    };
    const txOrder = { update: jest.fn().mockResolvedValue(failedOrder) };
    const txDeliveryLog = { create: jest.fn().mockResolvedValue({}) };
    const { service, prisma } = createService({
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValueOnce(lockedOrder).mockResolvedValueOnce(failedOrder)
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
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: false, message: 'platform rejected' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );

    await expect(service.deliverExternal('order-id', { reason: 'unit-test' })).rejects.toThrow(
      'platform rejected'
    );
    expect(txOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          deliveryStatus: 'failed'
        }
      })
    );
    expect(txDeliveryLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          deliveryStatus: 'failed',
          errorMessage: 'platform rejected'
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_delivery_external',
          status: 'failed',
          errorMessage: 'platform rejected'
        })
      })
    );
  });

  it('does not mark delivered when the external delivery endpoint returns no success evidence', async () => {
    const lockedOrder = {
      ...orderBase,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const failedOrder = {
      ...lockedOrder,
      deliveryStatus: 'failed'
    };
    const txOrder = { update: jest.fn().mockResolvedValue(failedOrder) };
    const txDeliveryLog = { create: jest.fn().mockResolvedValue({}) };
    const { service, prisma } = createService({
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValueOnce(lockedOrder).mockResolvedValueOnce(failedOrder)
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
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'accepted but no receipt' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );

    await expect(service.deliverExternal('order-id', { reason: 'unit-test' })).rejects.toThrow(
      'External delivery endpoint missing success evidence'
    );
    expect(txOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          deliveryStatus: 'failed'
        }
      })
    );
    expect(txDeliveryLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          deliveryStatus: 'failed',
          errorMessage: 'External delivery endpoint missing success evidence'
        })
      })
    );
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_delivery_external',
          status: 'failed',
          errorMessage: 'External delivery endpoint missing success evidence'
        })
      })
    );
  });

  it('blocks rate-limited external delivery before decrypting codes or sending HTTP', async () => {
    const lockedOrder = {
      ...orderBase,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const txOrder = { update: jest.fn() };
    const txDeliveryLog = { create: jest.fn() };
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
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValueOnce(lockedOrder)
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
          systemParameter: txSystemParameter,
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('rate-limited endpoint should not be called'));

    await expect(service.deliverExternal('order-id', { reason: 'unit-test' })).rejects.toThrow(
      '平台限流'
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(txOrder.update).not.toHaveBeenCalled();
    expect(txDeliveryLog.create).not.toHaveBeenCalled();
    expect(txSystemParameter.upsert).not.toHaveBeenCalled();
    expect(fieldEncryptionService.decrypt).not.toHaveBeenCalledWith('encrypted-code');
    expect(txSystemParameter.findUnique).toHaveBeenCalledWith({
      where: { key: `code_delivery_rate_limit_${orderBase.platformId}` }
    });
    expect(txExecuteRaw).toHaveBeenCalled();
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_delivery_external',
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

  it('blocks placeholder external delivery endpoint before decrypting codes or sending HTTP', async () => {
    const lockedOrder = {
      ...orderBase,
      lockedCodes: [
        {
          id: 'code-id',
          codeEncrypted: 'encrypted-code',
          codeTail: '0001',
          faceValue: new Prisma.Decimal('100'),
          cost: new Prisma.Decimal('90'),
          status: 'locked'
        }
      ],
      deliveredCodes: []
    };
    const txOrder = { update: jest.fn() };
    const txDeliveryLog = { create: jest.fn() };
    const { service, prisma, auditLogsService, fieldEncryptionService } = createService({
      codePlatformOrder: {
        findUnique: jest.fn().mockResolvedValueOnce(lockedOrder)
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
      },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          codeDeliveryLog: txDeliveryLog,
          codePlatformOrder: txOrder
        })
      )
    } as unknown as Partial<PrismaService>);
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('placeholder endpoint should not be called'));

    await expect(service.deliverExternal('order-id', { reason: 'unit-test' })).rejects.toThrow(
      '示例占位 URL'
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(txOrder.update).not.toHaveBeenCalled();
    expect(txDeliveryLog.create).not.toHaveBeenCalled();
    expect(fieldEncryptionService.decrypt).not.toHaveBeenCalledWith('encrypted-code');
    expect(prisma.platformSyncLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          syncType: 'code_delivery_external',
          status: 'failed',
          requestCount: 0,
          errorMessage: expect.stringContaining('示例占位 URL'),
          metadata: expect.objectContaining({
            reason: 'placeholder_code_delivery_endpoint_url',
            requestBlockedBeforeHttp: true
          })
        })
      })
    );
    expect(auditLogsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'code_order.deliver_external_blocked',
        afterData: expect.objectContaining({
          reason: 'placeholder_code_delivery_endpoint_url'
        })
      })
    );
  });
});
