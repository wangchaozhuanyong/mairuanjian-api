import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { IdBusinessV2AccountLockScope, Prisma as PrismaNamespace } from '@prisma/client';
import type { IdBusinessV2AccountLock, IdBusinessV2Order, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { FieldEncryptionService } from '../../common/crypto/field-encryption.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { CreateIdBusinessV2OrderDto } from './dto/create-id-business-v2-order.dto';
import { IdBusinessV2OrderLockService } from './id-business-v2-order-lock.service';
import { IdBusinessV2OrdersService } from './id-business-v2-orders.service';

interface NormalizedCreateOrderInput {
  customerId: string;
  serviceOptionId: string;
  accountId: string;
  settlementPlatformOptionId: string | null;
  platformOrderNo: string | null;
  websiteAccount: string | null;
  websiteAccountHash: string | null;
  receivedAmount: PrismaNamespace.Decimal;
  balanceAmount: PrismaNamespace.Decimal;
  openedAt: Date;
  dueAt: Date;
  lockScope: IdBusinessV2AccountLockScope;
  idempotencyKey: string;
  sortOrder: number;
  remark: string | null;
}

export interface CreateWaitingExternalOrderInput {
  customerId: string;
  serviceOptionId: string;
  accountId: string;
  settlementPlatformOptionId: string | null;
  platformOrderNo: string | null;
  websiteAccountEncrypted: string | null;
  websiteAccountHash: string | null;
  websiteAccountMasked: string | null;
  receivedAmount: PrismaNamespace.Decimal;
  balanceAmount: PrismaNamespace.Decimal;
  openedAt: Date;
  dueAt: Date;
  idempotencyKey: string;
  sortOrder: number;
  remark: string | null;
  sourceActivationId: string;
}

export interface CreateManualRenewalOrderInput {
  customerId: string;
  serviceOptionId: string;
  accountId: string;
  settlementPlatformOptionId: string | null;
  platformOrderNo: string | null;
  websiteAccountEncrypted: string | null;
  websiteAccountHash: string | null;
  websiteAccountMasked: string | null;
  receivedAmount: PrismaNamespace.Decimal;
  balanceAmount: PrismaNamespace.Decimal;
  openedAt: Date;
  dueAt: Date;
  idempotencyKey: string;
  sortOrder: number;
  remark: string | null;
}

export interface OrderEntryLockSummary {
  id: string;
  serviceOptionId: string | null;
  lockScope: IdBusinessV2AccountLockScope;
  status: string;
  lockedAt: Date;
  expiresAt: Date;
  endedAt: Date | null;
  endReason: string | null;
  reason: string | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;
const DECIMAL_PATTERN = /^\d+(\.\d{1,4})?$/;
const MAX_AMOUNT = new PrismaNamespace.Decimal('99999999999999.9999');
const MAX_SORT_ORDER = 1_000_000;
const MAX_CUSTOMERS = 50;

@Injectable()
export class IdBusinessV2OrderEntryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fieldEncryptionService: FieldEncryptionService,
    private readonly ordersService: IdBusinessV2OrdersService,
    private readonly orderLockService: IdBusinessV2OrderLockService
  ) {}

  async getEntryOptions(customerKeywordValue?: string) {
    const customerKeyword = this.normalizeOptionalString(customerKeywordValue, '客户搜索', 160);
    const phoneHash = customerKeyword
      ? this.fieldEncryptionService.hash(customerKeyword.replace(/\s+/g, ''))
      : null;

    const [customers, countries, categories, services, settlementPlatforms] =
      await this.prisma.$transaction([
        this.prisma.idBusinessV2Customer.findMany({
          where: {
            deletedAt: null,
            recordStatus: 'active',
            OR: customerKeyword
              ? [
                  {
                    name: {
                      contains: customerKeyword,
                      mode: 'insensitive'
                    }
                  },
                  {
                    wechat: {
                      contains: customerKeyword,
                      mode: 'insensitive'
                    }
                  },
                  {
                    phoneTail: {
                      contains: customerKeyword.slice(-8),
                      mode: 'insensitive'
                    }
                  },
                  {
                    phoneHash: phoneHash ?? undefined
                  }
                ]
              : undefined
          },
          select: {
            id: true,
            name: true,
            wechat: true,
            phoneMasked: true
          },
          take: MAX_CUSTOMERS,
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }]
        }),
        this.prisma.idBusinessV2Option.findMany({
          where: {
            type: 'country',
            status: 'active',
            deletedAt: null
          },
          select: {
            id: true,
            code: true,
            name: true,
            currencyCode: true
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }]
        }),
        this.prisma.idBusinessV2Option.findMany({
          where: {
            type: 'business_category',
            status: 'active',
            deletedAt: null,
            parentId: null
          },
          select: {
            id: true,
            code: true,
            name: true
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }]
        }),
        this.prisma.idBusinessV2Option.findMany({
          where: {
            type: 'service',
            status: 'active',
            deletedAt: null,
            businessAmount: {
              gt: 0
            },
            parent: {
              is: {
                type: 'business_category',
                status: 'active',
                deletedAt: null
              }
            },
            countryOption: {
              is: {
                type: 'country',
                status: 'active',
                deletedAt: null
              }
            }
          },
          select: {
            id: true,
            code: true,
            name: true,
            parentId: true,
            countryOptionId: true,
            businessAmount: true,
            countryOption: {
              select: {
                currencyCode: true
              }
            }
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }]
        }),
        this.prisma.idBusinessV2Option.findMany({
          where: {
            type: 'settlement_platform',
            status: 'active',
            deletedAt: null
          },
          select: {
            id: true,
            code: true,
            name: true,
            fixedFee: true,
            percentageFee: true
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }]
        })
      ]);

    return {
      customers: customers.map((customer) => ({
        id: customer.id,
        name: customer.name,
        wechat: customer.wechat,
        maskedPhone: customer.phoneMasked
      })),
      countries: countries.map((country) => ({
        ...country,
        children: categories
          .map((category) => ({
            ...category,
            children: services
              .filter(
                (service) =>
                  service.countryOptionId === country.id && service.parentId === category.id
              )
              .map((service) => ({
                id: service.id,
                code: service.code,
                name: service.name,
                businessAmount: service.businessAmount?.toString() ?? '0',
                currencyCode: service.countryOption?.currencyCode ?? country.currencyCode
              }))
          }))
          .filter((category) => category.children.length > 0)
      })),
      settlementPlatforms: settlementPlatforms.map((platform) => ({
        id: platform.id,
        code: platform.code,
        name: platform.name,
        fixedFee: platform.fixedFee.toString(),
        percentageFee: platform.percentageFee.toString()
      }))
    };
  }

  async create(dto: CreateIdBusinessV2OrderDto, operator?: AuthenticatedUser) {
    const input = this.normalizeCreateInput(dto);
    let transactionResult: {
      orderId: string;
      lock: OrderEntryLockSummary | null;
      idempotentReplay: boolean;
    };

    try {
      transactionResult = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.idBusinessV2Order.findUnique({
          where: {
            idempotencyKey: input.idempotencyKey
          },
          include: {
            locks: {
              orderBy: {
                lockedAt: 'desc'
              },
              take: 1
            }
          }
        });
        if (existing) {
          this.assertReplayMatches(existing, existing.locks[0] ?? null, input);
          return {
            orderId: existing.id,
            lock: this.toLockSummary(existing.locks[0] ?? null),
            idempotentReplay: true
          };
        }

        await this.assertActiveCustomer(tx, input.customerId);
        await this.assertActiveService(tx, input.serviceOptionId);
        const settlementPlatform = await this.resolveSettlementPlatform(
          tx,
          input.settlementPlatformOptionId
        );
        const platformFeeAmount = this.calculatePlatformFee(
          input.receivedAmount,
          settlementPlatform
        );
        const order = await tx.idBusinessV2Order.create({
          data: {
            orderNo: this.generateOrderNo(),
            customerId: input.customerId,
            serviceOptionId: input.serviceOptionId,
            accountId: null,
            settlementPlatformOptionId: input.settlementPlatformOptionId,
            platformOrderNo: input.platformOrderNo,
            websiteAccountEncrypted: this.fieldEncryptionService.encrypt(input.websiteAccount),
            websiteAccountHash: input.websiteAccountHash,
            websiteAccountMasked: this.maskWebsiteAccount(input.websiteAccount),
            receivedAmount: input.receivedAmount,
            platformFeeAmount,
            accountCostAmount: 0,
            balanceAmount: input.balanceAmount,
            balanceCostAmount: 0,
            refundCostAmount: null,
            profitAmount: null,
            status: 'pending',
            openedAt: input.openedAt,
            dueAt: input.dueAt,
            idempotencyKey: input.idempotencyKey,
            sortOrder: input.sortOrder,
            remark: input.remark,
            createdByUserId: operator?.id,
            updatedByUserId: operator?.id
          }
        });
        const reservation = await this.orderLockService.reserveAccountForOrderInTransaction(
          tx,
          {
            orderId: order.id,
            accountId: input.accountId,
            expiresAt: input.dueAt,
            lockScope: input.lockScope,
            reason: '订单录入'
          },
          operator
        );

        await this.writeCreateAuditLog(
          tx,
          order,
          input,
          platformFeeAmount,
          reservation.lock,
          operator
        );
        return {
          orderId: order.id,
          lock: reservation.lock,
          idempotentReplay: false
        };
      });
    } catch (error) {
      if (!this.isUniqueConstraintError(error)) {
        throw error;
      }

      const existing = await this.prisma.idBusinessV2Order.findUnique({
        where: {
          idempotencyKey: input.idempotencyKey
        },
        include: {
          locks: {
            orderBy: {
              lockedAt: 'desc'
            },
            take: 1
          }
        }
      });
      if (!existing) {
        throw new ConflictException('平台订单号已存在或订单刚被其他请求创建，请刷新后核对');
      }
      this.assertReplayMatches(existing, existing.locks[0] ?? null, input);
      transactionResult = {
        orderId: existing.id,
        lock: this.toLockSummary(existing.locks[0] ?? null),
        idempotentReplay: true
      };
    }

    return {
      order: await this.ordersService.get(transactionResult.orderId),
      lock: transactionResult.lock,
      idempotentReplay: transactionResult.idempotentReplay,
      nextStep: 'waiting_balance_consumption' as const
    };
  }

  async createWaitingExternalOrderInTransaction(
    tx: Prisma.TransactionClient,
    input: CreateWaitingExternalOrderInput,
    operator?: AuthenticatedUser
  ) {
    await this.assertActiveCustomer(tx, input.customerId);
    await this.assertActiveService(tx, input.serviceOptionId);
    const settlementPlatform = await this.resolveSettlementPlatform(
      tx,
      input.settlementPlatformOptionId
    );
    const platformFeeAmount = this.calculatePlatformFee(input.receivedAmount, settlementPlatform);
    const order = await tx.idBusinessV2Order.create({
      data: {
        orderNo: this.generateOrderNo(),
        customerId: input.customerId,
        serviceOptionId: input.serviceOptionId,
        accountId: input.accountId,
        settlementPlatformOptionId: input.settlementPlatformOptionId,
        platformOrderNo: input.platformOrderNo,
        websiteAccountEncrypted: input.websiteAccountEncrypted,
        websiteAccountHash: input.websiteAccountHash,
        websiteAccountMasked: input.websiteAccountMasked,
        receivedAmount: input.receivedAmount,
        platformFeeAmount,
        accountCostAmount: 0,
        balanceAmount: input.balanceAmount,
        balanceCostAmount: 0,
        refundCostAmount: null,
        profitAmount: null,
        status: 'waiting_external',
        openedAt: input.openedAt,
        dueAt: input.dueAt,
        idempotencyKey: input.idempotencyKey,
        sortOrder: input.sortOrder,
        remark: input.remark,
        createdByUserId: operator?.id,
        updatedByUserId: operator?.id
      }
    });

    await tx.auditLog.create({
      data: {
        userId: operator?.id,
        module: 'id_business_v2',
        action: 'id_business_v2.renewal.open_request.order_create',
        objectType: 'id_business_v2_order',
        objectId: order.id,
        afterData: {
          orderNo: order.orderNo,
          sourceActivationId: input.sourceActivationId,
          customerId: input.customerId,
          serviceOptionId: input.serviceOptionId,
          accountId: input.accountId,
          settlementPlatformOptionId: input.settlementPlatformOptionId,
          platformOrderNo: input.platformOrderNo,
          websiteAccountMasked: input.websiteAccountMasked,
          receivedAmount: input.receivedAmount.toString(),
          platformFeeAmount: platformFeeAmount.toString(),
          balanceAmount: input.balanceAmount.toString(),
          openedAt: input.openedAt,
          dueAt: input.dueAt,
          status: 'waiting_external',
          balanceConsumed: false,
          appleOfficialOpenExecuted: false,
          nextStep: 'waiting_apple_execution'
        },
        remark: `创建 V2 续费待执行订单：${order.orderNo}`
      }
    });

    return {
      order,
      platformFeeAmount
    };
  }

  async createManualRenewalOrderInTransaction(
    tx: Prisma.TransactionClient,
    input: CreateManualRenewalOrderInput,
    operator?: AuthenticatedUser
  ) {
    await this.assertActiveCustomer(tx, input.customerId);
    await this.assertActiveService(tx, input.serviceOptionId);
    const settlementPlatform = await this.resolveSettlementPlatform(
      tx,
      input.settlementPlatformOptionId
    );
    const platformFeeAmount = this.calculatePlatformFee(input.receivedAmount, settlementPlatform);
    const statusChangedAt = new Date();
    const order = await tx.idBusinessV2Order.create({
      data: {
        orderNo: this.generateOrderNo(),
        customerId: input.customerId,
        serviceOptionId: input.serviceOptionId,
        accountId: input.accountId,
        settlementPlatformOptionId: input.settlementPlatformOptionId,
        platformOrderNo: input.platformOrderNo,
        websiteAccountEncrypted: input.websiteAccountEncrypted,
        websiteAccountHash: input.websiteAccountHash,
        websiteAccountMasked: input.websiteAccountMasked,
        receivedAmount: input.receivedAmount,
        platformFeeAmount,
        accountCostAmount: 0,
        balanceAmount: input.balanceAmount,
        balanceCostAmount: 0,
        refundCostAmount: null,
        profitAmount: null,
        status: 'processing',
        statusChangedAt,
        openedAt: input.openedAt,
        dueAt: input.dueAt,
        idempotencyKey: input.idempotencyKey,
        sortOrder: input.sortOrder,
        remark: input.remark,
        createdByUserId: operator?.id,
        updatedByUserId: operator?.id
      }
    });

    return {
      order,
      platformFeeAmount
    };
  }

  private normalizeCreateInput(dto: CreateIdBusinessV2OrderDto): NormalizedCreateOrderInput {
    const customerId = this.normalizeUuid(dto.customerId, '客户');
    const serviceOptionId = this.normalizeUuid(dto.serviceOptionId, '业务');
    const accountId = this.normalizeUuid(dto.accountId, '使用 ID');
    const settlementPlatformOptionId = this.normalizeOptionalUuid(
      dto.settlementPlatformOptionId,
      '结算平台'
    );
    const platformOrderNo = this.normalizeOptionalString(dto.platformOrderNo, '平台订单号', 160);
    if (platformOrderNo && !settlementPlatformOptionId) {
      throw new BadRequestException('填写平台订单号时必须选择结算平台');
    }

    const websiteAccount = this.normalizeOptionalString(dto.websiteAccount, '客户网站账号', 255);
    const receivedAmount = this.normalizeAmount(dto.receivedAmount, '实收金额', true);
    const balanceAmount = this.normalizeAmount(dto.balanceAmount, '消耗余额', false);
    const openedAt = this.normalizeDate(dto.openedAt, '开通时间');
    const dueAt = this.normalizeDate(dto.dueAt, '到期时间');
    if (dueAt.getTime() <= openedAt.getTime()) {
      throw new BadRequestException('到期时间必须晚于开通时间');
    }
    if (dueAt.getTime() <= Date.now()) {
      throw new BadRequestException('到期时间必须晚于当前时间');
    }

    return {
      customerId,
      serviceOptionId,
      accountId,
      settlementPlatformOptionId,
      platformOrderNo,
      websiteAccount,
      websiteAccountHash: this.fieldEncryptionService.hash(websiteAccount),
      receivedAmount,
      balanceAmount,
      openedAt,
      dueAt,
      lockScope: this.normalizeLockScope(dto.lockScope),
      idempotencyKey: this.buildIdempotencyKey(this.normalizeIdempotencyKey(dto.idempotencyKey)),
      sortOrder: this.normalizeSortOrder(dto.sortOrder),
      remark: this.normalizeOptionalString(dto.remark, '备注', 2000)
    };
  }

  private async assertActiveCustomer(tx: Prisma.TransactionClient, customerId: string) {
    const customer = await tx.idBusinessV2Customer.findFirst({
      where: {
        id: customerId,
        recordStatus: 'active',
        deletedAt: null
      },
      select: {
        id: true
      }
    });
    if (!customer) {
      throw new BadRequestException('客户不存在、已停用或已删除');
    }
  }

  private async assertActiveService(tx: Prisma.TransactionClient, serviceOptionId: string) {
    const service = await tx.idBusinessV2Option.findFirst({
      where: {
        id: serviceOptionId,
        type: 'service',
        status: 'active',
        deletedAt: null,
        businessAmount: {
          gt: 0
        },
        parent: {
          is: {
            type: 'business_category',
            status: 'active',
            deletedAt: null
          }
        },
        countryOption: {
          is: {
            type: 'country',
            status: 'active',
            deletedAt: null,
            currencyCode: {
              not: null
            }
          }
        }
      },
      select: {
        id: true
      }
    });
    if (!service) {
      throw new BadRequestException('业务不存在、已停用或尚未配置国家、金额和货币');
    }
  }

  private async resolveSettlementPlatform(
    tx: Prisma.TransactionClient,
    settlementPlatformOptionId: string | null
  ) {
    if (!settlementPlatformOptionId) return null;
    const platform = await tx.idBusinessV2Option.findFirst({
      where: {
        id: settlementPlatformOptionId,
        type: 'settlement_platform',
        status: 'active',
        deletedAt: null
      },
      select: {
        id: true,
        fixedFee: true,
        percentageFee: true
      }
    });
    if (!platform) {
      throw new BadRequestException('结算平台不存在或已停用');
    }
    return platform;
  }

  private calculatePlatformFee(
    receivedAmount: PrismaNamespace.Decimal,
    platform: {
      fixedFee: PrismaNamespace.Decimal;
      percentageFee: PrismaNamespace.Decimal;
    } | null
  ) {
    if (!platform) return new PrismaNamespace.Decimal(0);
    const platformFeeAmount = platform.fixedFee
      .plus(receivedAmount.mul(platform.percentageFee).div(100))
      .toDecimalPlaces(4);
    if (platformFeeAmount.greaterThan(MAX_AMOUNT)) {
      throw new BadRequestException('平台手续费数值过大');
    }
    return platformFeeAmount;
  }

  private assertReplayMatches(
    order: IdBusinessV2Order,
    lock: IdBusinessV2AccountLock | null,
    input: NormalizedCreateOrderInput
  ) {
    if (order.deletedAt) {
      throw new ConflictException('该幂等请求对应的订单已经删除，不能重新创建');
    }
    if (
      order.customerId !== input.customerId ||
      order.serviceOptionId !== input.serviceOptionId ||
      order.accountId !== input.accountId ||
      order.settlementPlatformOptionId !== input.settlementPlatformOptionId ||
      order.platformOrderNo !== input.platformOrderNo ||
      order.websiteAccountHash !== input.websiteAccountHash ||
      !order.receivedAmount.equals(input.receivedAmount) ||
      !order.balanceAmount.equals(input.balanceAmount) ||
      order.openedAt?.getTime() !== input.openedAt.getTime() ||
      order.dueAt?.getTime() !== input.dueAt.getTime() ||
      order.sortOrder !== input.sortOrder ||
      order.remark !== input.remark ||
      lock?.accountId !== input.accountId ||
      lock.lockScope !== input.lockScope
    ) {
      throw new ConflictException('幂等键已用于其他订单内容，请刷新后重新提交');
    }
  }

  private async writeCreateAuditLog(
    tx: Prisma.TransactionClient,
    order: IdBusinessV2Order,
    input: NormalizedCreateOrderInput,
    platformFeeAmount: PrismaNamespace.Decimal,
    lock: {
      id: string;
      lockScope: IdBusinessV2AccountLockScope;
      expiresAt: Date;
    },
    operator?: AuthenticatedUser
  ) {
    await tx.auditLog.create({
      data: {
        userId: operator?.id,
        module: 'id_business_v2',
        action: 'id_business_v2.order.create_pending',
        objectType: 'id_business_v2_order',
        objectId: order.id,
        afterData: {
          orderNo: order.orderNo,
          customerId: input.customerId,
          serviceOptionId: input.serviceOptionId,
          accountId: input.accountId,
          settlementPlatformOptionId: input.settlementPlatformOptionId,
          platformOrderNo: input.platformOrderNo,
          websiteAccountMasked: this.maskWebsiteAccount(input.websiteAccount),
          receivedAmount: input.receivedAmount.toString(),
          platformFeeAmount: platformFeeAmount.toString(),
          balanceAmount: input.balanceAmount.toString(),
          openedAt: input.openedAt,
          dueAt: input.dueAt,
          status: 'pending',
          lockId: lock.id,
          lockScope: lock.lockScope,
          lockExpiresAt: lock.expiresAt,
          nextStep: 'waiting_balance_consumption'
        },
        remark: `创建 V2 待处理订单并锁定 ID：${order.orderNo}`
      }
    });
  }

  private toLockSummary(lock: IdBusinessV2AccountLock | null): OrderEntryLockSummary | null {
    if (!lock) return null;
    return {
      id: lock.id,
      serviceOptionId: lock.serviceOptionId,
      lockScope: lock.lockScope,
      status: lock.status,
      lockedAt: lock.lockedAt,
      expiresAt: lock.expiresAt,
      endedAt: lock.endedAt,
      endReason: lock.endReason,
      reason: lock.reason
    };
  }

  private normalizeUuid(value: unknown, label: string) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!UUID_PATTERN.test(normalized)) {
      throw new BadRequestException(`${label}格式无效`);
    }
    return normalized;
  }

  private normalizeOptionalUuid(value: unknown, label: string) {
    if (value === undefined || value === null || value === '') return null;
    return this.normalizeUuid(value, label);
  }

  private normalizeOptionalString(value: unknown, label: string, maxLength: number) {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new BadRequestException(`${label}格式无效`);
    }
    const normalized = String(value).trim();
    if (normalized.length > maxLength) {
      throw new BadRequestException(`${label}不能超过 ${maxLength} 个字符`);
    }
    return normalized || null;
  }

  private normalizeAmount(value: unknown, label: string, allowZero: boolean) {
    const normalized =
      typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
    if (!DECIMAL_PATTERN.test(normalized)) {
      throw new BadRequestException(`${label}必须是最多 4 位小数的非负数`);
    }
    const amount = new PrismaNamespace.Decimal(normalized);
    if ((!allowZero && amount.lessThanOrEqualTo(0)) || (allowZero && amount.lessThan(0))) {
      throw new BadRequestException(`${label}${allowZero ? '不能为负数' : '必须大于 0'}`);
    }
    if (amount.greaterThan(MAX_AMOUNT)) {
      throw new BadRequestException(`${label}数值过大`);
    }
    return amount;
  }

  private normalizeDate(value: unknown, label: string) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`${label}不能为空`);
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(`${label}格式无效`);
    }
    return date;
  }

  private normalizeLockScope(value: unknown): IdBusinessV2AccountLockScope {
    if (value === undefined || value === null || value === '') {
      return IdBusinessV2AccountLockScope.by_service;
    }
    if (
      value === IdBusinessV2AccountLockScope.by_service ||
      value === IdBusinessV2AccountLockScope.global
    ) {
      return value;
    }
    throw new BadRequestException('锁定范围无效');
  }

  private normalizeIdempotencyKey(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!IDEMPOTENCY_KEY_PATTERN.test(normalized)) {
      throw new BadRequestException('幂等键必须是 8 至 100 位字母、数字或 ._:-');
    }
    return normalized;
  }

  private buildIdempotencyKey(value: string) {
    return `order_entry:${value}`;
  }

  private normalizeSortOrder(value: unknown) {
    if (value === undefined || value === null || value === '') return 0;
    const sortOrder = Number(value);
    if (!Number.isInteger(sortOrder) || Math.abs(sortOrder) > MAX_SORT_ORDER) {
      throw new BadRequestException(`排序必须是 ${-MAX_SORT_ORDER} 到 ${MAX_SORT_ORDER} 的整数`);
    }
    return sortOrder;
  }

  private generateOrderNo() {
    const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    return `V2${day}${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`;
  }

  private maskWebsiteAccount(value: string | null) {
    if (!value) return null;
    const [name, domain] = value.split('@');
    if (domain) {
      const prefix = name.length <= 2 ? `${name[0] ?? '*'}***` : `${name.slice(0, 2)}***`;
      return `${prefix}@${domain}`;
    }
    if (value.length <= 4) return '****';
    return `${value.slice(0, 2)}***${value.slice(-2)}`;
  }

  private isUniqueConstraintError(error: unknown) {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 'P2002'
    );
  }
}
