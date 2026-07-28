import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { Prisma as PrismaNamespace } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { PrismaService } from '../../common/prisma/prisma.service';
import { IdBusinessV2ActivationStatusService } from '../activations/id-business-v2-activation-status.service';
import { IdBusinessV2BalanceCalculatorService } from '../balances/id-business-v2-balance-calculator.service';
import { IdBusinessV2OrderEntryService } from '../orders/id-business-v2-order-entry.service';
import { IdBusinessV2OrdersService } from '../orders/id-business-v2-orders.service';
import type { CreateIdBusinessV2ManualRenewalDto } from './dto/create-id-business-v2-manual-renewal.dto';
import { ACTIVE_RENEWAL_OPERATION_STATUSES } from './id-business-v2-renewal-operation.constants';

interface NormalizedManualRenewal {
  serviceOptionId: string;
  settlementPlatformOptionId: string | null;
  platformOrderNo: string | null;
  receivedAmount: PrismaNamespace.Decimal;
  balanceAmount: PrismaNamespace.Decimal;
  openedAt: Date;
  dueAt: Date;
  idempotencyKey: string;
  sortOrder: number | null;
  remark: string | null;
}

interface LockedAccount {
  id: string;
  currentBalance: PrismaNamespace.Decimal;
  balanceCostAmount: PrismaNamespace.Decimal;
  purchaseCost: PrismaNamespace.Decimal;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;
const DECIMAL_PATTERN = /^\d+(\.\d{1,4})?$/;
const MAX_AMOUNT = new PrismaNamespace.Decimal('99999999999999.9999');
const MAX_SORT_ORDER = 1_000_000;
const ROUNDING_MODE = PrismaNamespace.Decimal.ROUND_HALF_UP;

const REPLAY_INCLUDE = {
  activation: true,
  balanceLedger: {
    where: {
      entryType: 'order_consumption' as const
    },
    take: 1,
    orderBy: {
      createdAt: 'asc' as const
    }
  }
} satisfies Prisma.IdBusinessV2OrderInclude;

type ReplayOrder = Prisma.IdBusinessV2OrderGetPayload<{
  include: typeof REPLAY_INCLUDE;
}>;

@Injectable()
export class IdBusinessV2ManualRenewalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activationStatusService: IdBusinessV2ActivationStatusService,
    private readonly balanceCalculator: IdBusinessV2BalanceCalculatorService,
    private readonly orderEntryService: IdBusinessV2OrderEntryService,
    private readonly ordersService: IdBusinessV2OrdersService
  ) {}

  async listOptions() {
    const [settlementPlatforms, services] = await Promise.all([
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
          businessAmount: true,
          parent: {
            select: {
              id: true,
              name: true
            }
          },
          countryOption: {
            select: {
              id: true,
              code: true,
              name: true,
              currencyCode: true
            }
          }
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }]
      })
    ]);

    return {
      settlementPlatforms: settlementPlatforms.map((platform) => ({
        ...platform,
        fixedFee: platform.fixedFee.toString(),
        percentageFee: platform.percentageFee.toString()
      })),
      services: services.map((service) => ({
        id: service.id,
        code: service.code,
        name: service.name,
        category: service.parent
          ? {
              id: service.parent.id,
              name: service.parent.name
            }
          : null,
        country: service.countryOption,
        businessAmount: service.businessAmount?.toString() ?? '0',
        currencyCode: service.countryOption?.currencyCode ?? null
      }))
    };
  }

  async create(
    activationIdValue: string,
    dto: CreateIdBusinessV2ManualRenewalDto,
    operator?: AuthenticatedUser
  ) {
    const activationId = this.normalizeUuid(activationIdValue, '续费记录');
    const input = this.normalizeInput(activationId, dto);
    let result: {
      orderId: string;
      activation: {
        id: string;
        orderId: string;
        customerId: string;
        accountId: string;
        serviceOptionId: string;
        openedAt: Date;
        dueAt: Date | null;
        status: string;
        sortOrder: number;
        createdAt: Date;
      };
      ledgerEntry: {
        id: string;
        accountId: string;
        balanceAmount: PrismaNamespace.Decimal;
        costAmount: PrismaNamespace.Decimal;
        balanceBefore: PrismaNamespace.Decimal;
        balanceAfter: PrismaNamespace.Decimal;
        costBefore: PrismaNamespace.Decimal;
        costAfter: PrismaNamespace.Decimal;
        averageCostBefore: PrismaNamespace.Decimal;
        averageCostAfter: PrismaNamespace.Decimal;
        createdAt: Date;
      };
      profitAmount: PrismaNamespace.Decimal;
      idempotentReplay: boolean;
    };

    try {
      result = await this.prisma.$transaction(async (tx) => {
        const replay = await tx.idBusinessV2Order.findUnique({
          where: {
            idempotencyKey: input.idempotencyKey
          },
          include: REPLAY_INCLUDE
        });
        if (replay) {
          return this.buildReplayResult(replay, input);
        }

        await this.lockActivation(tx, activationId);
        const evaluatedAt = new Date();
        const sourceActivation = await tx.idBusinessV2Activation.findFirst({
          where: {
            id: activationId,
            AND: [this.activationStatusService.buildRenewalWorkbenchWhere(evaluatedAt)]
          },
          include: {
            order: true,
            account: {
              include: {
                countryOption: {
                  select: {
                    id: true,
                    code: true,
                    name: true
                  }
                },
                statusOption: {
                  select: {
                    code: true,
                    status: true,
                    deletedAt: true
                  }
                }
              }
            }
          }
        });
        if (!sourceActivation) {
          throw new NotFoundException('续费记录不存在或已不在可处理范围');
        }
        if (sourceActivation.order.status !== 'completed' || sourceActivation.order.deletedAt) {
          throw new ConflictException('原订单不是有效的已完成订单，不能续费');
        }
        if (!sourceActivation.dueAt) {
          throw new ConflictException('原开通记录缺少到期时间，不能续费');
        }
        if (input.openedAt.getTime() < sourceActivation.dueAt.getTime()) {
          throw new BadRequestException('续费开始时间不能早于原到期时间');
        }
        if (
          sourceActivation.account.recordStatus !== 'active' ||
          sourceActivation.account.deletedAt ||
          sourceActivation.account.statusOption.code !== 'normal' ||
          sourceActivation.account.statusOption.status !== 'active' ||
          sourceActivation.account.statusOption.deletedAt
        ) {
          throw new ConflictException('只有启用且状态正常的 ID 才能续费');
        }

        const selectedService = await tx.idBusinessV2Option.findFirst({
          where: {
            id: input.serviceOptionId,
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
            countryOption: {
              select: {
                id: true,
                code: true,
                name: true
              }
            }
          }
        });
        if (!selectedService) {
          throw new BadRequestException('续费业务不存在或已停用');
        }
        if (
          !selectedService.countryOption ||
          selectedService.countryOption.id !== sourceActivation.account.countryOption.id
        ) {
          throw new ConflictException('续费业务所属国家与当前 ID 国家不一致');
        }

        const account = await this.lockAccount(tx, sourceActivation.accountId);
        const [activeRenewalOperation, activeOrderLock, duplicateRenewalOrder] = await Promise.all([
          tx.idBusinessV2RenewalOperation.findFirst({
            where: {
              accountId: sourceActivation.accountId,
              status: {
                in: ACTIVE_RENEWAL_OPERATION_STATUSES
              }
            },
            select: {
              id: true
            }
          }),
          tx.idBusinessV2AccountLock.findFirst({
            where: {
              accountId: sourceActivation.accountId,
              status: 'active',
              expiresAt: {
                gt: evaluatedAt
              },
              order: {
                is: {
                  status: {
                    in: ['draft', 'pending', 'waiting_external', 'processing']
                  },
                  deletedAt: null
                }
              }
            },
            select: {
              id: true
            }
          }),
          tx.idBusinessV2Order.findFirst({
            where: {
              id: {
                not: sourceActivation.orderId
              },
              accountId: sourceActivation.accountId,
              serviceOptionId: input.serviceOptionId,
              openedAt: input.openedAt,
              dueAt: input.dueAt,
              status: 'completed',
              deletedAt: null,
              activation: {
                is: {
                  accountId: sourceActivation.accountId,
                  serviceOptionId: input.serviceOptionId,
                  openedAt: input.openedAt,
                  dueAt: input.dueAt
                }
              }
            },
            select: {
              id: true,
              orderNo: true
            }
          })
        ]);
        if (activeRenewalOperation) {
          throw new ConflictException('该 ID 仍有旧续费任务待处理，请先关闭后再手工续费');
        }
        if (activeOrderLock) {
          throw new ConflictException('该 ID 已被其他订单占用，请处理完成后再续费');
        }
        if (duplicateRenewalOrder) {
          throw new ConflictException(
            `相同续费周期的订单 ${duplicateRenewalOrder.orderNo} 已完成，请勿重复扣款`
          );
        }

        const movement = this.balanceCalculator.calculateConsumption(
          {
            currentBalance: account.currentBalance,
            balanceCostAmount: account.balanceCostAmount
          },
          input.balanceAmount
        );
        const createdOrder = await this.orderEntryService.createManualRenewalOrderInTransaction(
          tx,
          {
            customerId: sourceActivation.customerId,
            serviceOptionId: input.serviceOptionId,
            accountId: sourceActivation.accountId,
            settlementPlatformOptionId: input.settlementPlatformOptionId,
            platformOrderNo: input.platformOrderNo,
            websiteAccountEncrypted: sourceActivation.order.websiteAccountEncrypted,
            websiteAccountHash: sourceActivation.order.websiteAccountHash,
            websiteAccountMasked: sourceActivation.order.websiteAccountMasked,
            receivedAmount: input.receivedAmount,
            balanceAmount: input.balanceAmount,
            openedAt: input.openedAt,
            dueAt: input.dueAt,
            idempotencyKey: input.idempotencyKey,
            sortOrder: input.sortOrder ?? sourceActivation.sortOrder,
            remark: input.remark
          },
          operator
        );
        const refundCostAmount = new PrismaNamespace.Decimal(0);
        const profitAmount = input.receivedAmount
          .minus(createdOrder.platformFeeAmount)
          .minus(movement.costAmount)
          .minus(refundCostAmount)
          .toDecimalPlaces(4, ROUNDING_MODE);
        if (profitAmount.abs().greaterThan(MAX_AMOUNT)) {
          throw new BadRequestException('续费订单利润数值超出数据库范围');
        }

        const ledgerEntry = await tx.idBusinessV2BalanceLedger.create({
          data: {
            accountId: account.id,
            giftCardId: null,
            orderId: createdOrder.order.id,
            entryType: 'order_consumption',
            direction: 'debit',
            balanceAmount: movement.balanceAmount,
            costAmount: movement.costAmount,
            balanceBefore: movement.balanceBefore,
            balanceAfter: movement.balanceAfter,
            costBefore: movement.costBefore,
            costAfter: movement.costAfter,
            averageCostBefore: movement.averageCostBefore,
            averageCostAfter: movement.averageCostAfter,
            reversalOfEntryId: null,
            idempotencyKey: `manual_renewal:${createdOrder.order.id}:consumption`,
            remark: `手工续费余额扣减：${createdOrder.order.orderNo}`,
            createdByUserId: operator?.id
          }
        });
        await tx.idBusinessV2Account.update({
          where: {
            id: account.id
          },
          data: {
            currentBalance: movement.balanceAfter,
            balanceCostAmount: movement.costAfter,
            updatedByUserId: operator?.id
          }
        });
        const completedAt = new Date();
        await tx.idBusinessV2Order.update({
          where: {
            id: createdOrder.order.id
          },
          data: {
            accountCostAmount: account.purchaseCost,
            balanceCostAmount: movement.costAmount,
            refundCostAmount,
            profitAmount,
            status: 'completed',
            statusChangedAt: completedAt,
            updatedByUserId: operator?.id
          }
        });
        const activation = await tx.idBusinessV2Activation.create({
          data: {
            orderId: createdOrder.order.id,
            renewedFromActivationId: sourceActivation.id,
            customerId: sourceActivation.customerId,
            accountId: account.id,
            serviceOptionId: input.serviceOptionId,
            openedAt: input.openedAt,
            dueAt: input.dueAt,
            status: 'active',
            statusChangedAt: completedAt,
            autoRenewalStatus: 'unknown',
            autoRenewalChangedAt: null,
            sortOrder: input.sortOrder ?? sourceActivation.sortOrder,
            remark: input.remark,
            createdByUserId: operator?.id,
            updatedByUserId: operator?.id
          }
        });

        await tx.auditLog.create({
          data: {
            userId: operator?.id,
            module: 'id_business_v2',
            action: 'id_business_v2.renewal.manual.complete',
            objectType: 'id_business_v2_order',
            objectId: createdOrder.order.id,
            beforeData: {
              sourceActivationId: sourceActivation.id,
              sourceOrderId: sourceActivation.orderId,
              accountId: account.id,
              appleIdMasked: sourceActivation.account.appleIdMasked,
              balance: movement.balanceBefore.toString(),
              balanceCostAmount: movement.costBefore.toString()
            },
            afterData: {
              executionMode: 'manual_operator_confirmation',
              orderId: createdOrder.order.id,
              orderNo: createdOrder.order.orderNo,
              activationId: activation.id,
              customerId: sourceActivation.customerId,
              serviceOptionId: input.serviceOptionId,
              websiteAccountMasked: sourceActivation.order.websiteAccountMasked,
              consumedBalance: movement.balanceAmount.toString(),
              consumedCost: movement.costAmount.toString(),
              balance: movement.balanceAfter.toString(),
              balanceCostAmount: movement.costAfter.toString(),
              platformFeeAmount: createdOrder.platformFeeAmount.toString(),
              profitAmount: profitAmount.toString(),
              openedAt: input.openedAt,
              dueAt: input.dueAt,
              appleAutomationUsed: false
            },
            remark: `手工续费完成，已扣减余额并生成续费记录：${createdOrder.order.orderNo}`
          }
        });

        return {
          orderId: createdOrder.order.id,
          activation,
          ledgerEntry,
          profitAmount,
          idempotentReplay: false
        };
      });
    } catch (error) {
      if (!this.isUniqueConstraintError(error)) throw error;
      const replay = await this.prisma.idBusinessV2Order.findUnique({
        where: {
          idempotencyKey: input.idempotencyKey
        },
        include: REPLAY_INCLUDE
      });
      if (!replay) {
        throw new ConflictException('平台订单号已存在或续费刚被其他请求处理，请刷新后核对');
      }
      result = this.buildReplayResult(replay, input);
    }

    return {
      order: await this.ordersService.get(result.orderId),
      activation: result.activation,
      ledgerEntry: this.toLedgerResponse(result.ledgerEntry),
      balance: {
        before: result.ledgerEntry.balanceBefore.toString(),
        consumed: result.ledgerEntry.balanceAmount.toString(),
        after: result.ledgerEntry.balanceAfter.toString(),
        costBefore: result.ledgerEntry.costBefore.toString(),
        consumedCost: result.ledgerEntry.costAmount.toString(),
        costAfter: result.ledgerEntry.costAfter.toString(),
        averageCostBefore: result.ledgerEntry.averageCostBefore.toString(),
        averageCostAfter: result.ledgerEntry.averageCostAfter.toString()
      },
      profitAmount: result.profitAmount.toString(),
      idempotentReplay: result.idempotentReplay,
      executionBoundary: {
        manualAccountingCompleted: true,
        systemBalanceConsumed: true,
        activationCreated: true,
        appleOfficialActionPerformed: false,
        appleAutomationUsed: false,
        nextStep: 'completed' as const
      }
    };
  }

  private buildReplayResult(order: ReplayOrder, input: NormalizedManualRenewal) {
    const activation = order.activation;
    const ledgerEntry = order.balanceLedger[0];
    this.assertReplayMatches(order, activation, ledgerEntry, input);
    return {
      orderId: order.id,
      activation: activation!,
      ledgerEntry: ledgerEntry!,
      profitAmount: order.profitAmount!,
      idempotentReplay: true
    };
  }

  private assertReplayMatches(
    order: ReplayOrder,
    activation: ReplayOrder['activation'],
    ledgerEntry: ReplayOrder['balanceLedger'][number] | undefined,
    input: NormalizedManualRenewal
  ) {
    const commonFieldsMatch =
      order.serviceOptionId === input.serviceOptionId &&
      order.settlementPlatformOptionId === input.settlementPlatformOptionId &&
      order.platformOrderNo === input.platformOrderNo &&
      order.receivedAmount.equals(input.receivedAmount) &&
      order.balanceAmount.equals(input.balanceAmount) &&
      order.openedAt?.getTime() === input.openedAt.getTime() &&
      order.dueAt?.getTime() === input.dueAt.getTime() &&
      (input.sortOrder === null || order.sortOrder === input.sortOrder) &&
      order.remark === input.remark;
    const completionEvidenceValid =
      order.status === 'completed' &&
      !order.deletedAt &&
      order.profitAmount !== null &&
      activation !== null &&
      activation.orderId === order.id &&
      activation.customerId === order.customerId &&
      activation.accountId === order.accountId &&
      activation.serviceOptionId === order.serviceOptionId &&
      ledgerEntry !== undefined &&
      ledgerEntry.orderId === order.id &&
      ledgerEntry.accountId === order.accountId &&
      ledgerEntry.entryType === 'order_consumption' &&
      ledgerEntry.direction === 'debit' &&
      ledgerEntry.balanceAmount.equals(order.balanceAmount) &&
      ledgerEntry.costAmount.equals(order.balanceCostAmount);
    if (!commonFieldsMatch) {
      throw new ConflictException('幂等键已用于其他手工续费内容，请刷新后重新提交');
    }
    if (!completionEvidenceValid) {
      throw new ConflictException('续费订单缺少完整扣款或开通证据，请人工核对');
    }
  }

  private async lockActivation(tx: Prisma.TransactionClient, activationId: string) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>(PrismaNamespace.sql`
      SELECT "id"
      FROM "id_business_v2_activations"
      WHERE "id" = CAST(${activationId} AS UUID)
      FOR UPDATE
    `);
    if (!rows[0]) {
      throw new NotFoundException('续费记录不存在或已不在可处理范围');
    }
  }

  private async lockAccount(tx: Prisma.TransactionClient, accountId: string) {
    const rows = await tx.$queryRaw<LockedAccount[]>(PrismaNamespace.sql`
      SELECT
        "id",
        "current_balance" AS "currentBalance",
        "balance_cost_amount" AS "balanceCostAmount",
        "purchase_cost" AS "purchaseCost"
      FROM "id_business_v2_accounts"
      WHERE
        "id" = CAST(${accountId} AS UUID)
        AND "record_status" = 'active'
        AND "deleted_at" IS NULL
      FOR UPDATE
    `);
    if (!rows[0]) {
      throw new ConflictException('ID 不存在、已停用或已删除');
    }
    return rows[0];
  }

  private normalizeInput(
    activationId: string,
    dto: CreateIdBusinessV2ManualRenewalDto
  ): NormalizedManualRenewal {
    const serviceOptionId = this.normalizeUuid(dto.serviceOptionId, '续费业务');
    const settlementPlatformOptionId = this.normalizeOptionalUuid(
      dto.settlementPlatformOptionId,
      '结算平台'
    );
    const platformOrderNo = this.normalizeOptionalString(dto.platformOrderNo, '平台订单号', 160);
    if (platformOrderNo && !settlementPlatformOptionId) {
      throw new BadRequestException('填写平台订单号时必须选择结算平台');
    }
    const receivedAmount = this.normalizeAmount(dto.receivedAmount, '实收金额', true);
    const balanceAmount = this.normalizeAmount(dto.balanceAmount, '消耗余额', false);
    const openedAt = this.normalizeDate(dto.openedAt, '续费开始时间');
    const dueAt = this.normalizeDate(dto.dueAt, '续费到期时间');
    if (dueAt.getTime() <= openedAt.getTime()) {
      throw new BadRequestException('续费到期时间必须晚于开始时间');
    }
    if (dueAt.getTime() <= Date.now()) {
      throw new BadRequestException('续费到期时间必须晚于当前时间');
    }
    return {
      serviceOptionId,
      settlementPlatformOptionId,
      platformOrderNo,
      receivedAmount,
      balanceAmount,
      openedAt,
      dueAt,
      idempotencyKey: `manual_renewal:${activationId}:${this.normalizeIdempotencyKey(dto.idempotencyKey)}`,
      sortOrder: this.normalizeSortOrder(dto.sortOrder),
      remark: this.normalizeOptionalString(dto.remark, '备注', 2000)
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

  private normalizeIdempotencyKey(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!IDEMPOTENCY_KEY_PATTERN.test(normalized)) {
      throw new BadRequestException('幂等键必须是 8 至 100 位字母、数字或 ._:-');
    }
    return normalized;
  }

  private normalizeSortOrder(value: unknown) {
    if (value === undefined || value === null || value === '') return null;
    const sortOrder = Number(value);
    if (!Number.isInteger(sortOrder) || Math.abs(sortOrder) > MAX_SORT_ORDER) {
      throw new BadRequestException(`排序必须是 ${-MAX_SORT_ORDER} 到 ${MAX_SORT_ORDER} 的整数`);
    }
    return sortOrder;
  }

  private toLedgerResponse(entry: {
    id: string;
    accountId: string;
    balanceAmount: PrismaNamespace.Decimal;
    costAmount: PrismaNamespace.Decimal;
    balanceBefore: PrismaNamespace.Decimal;
    balanceAfter: PrismaNamespace.Decimal;
    costBefore: PrismaNamespace.Decimal;
    costAfter: PrismaNamespace.Decimal;
    averageCostBefore: PrismaNamespace.Decimal;
    averageCostAfter: PrismaNamespace.Decimal;
    createdAt: Date;
  }) {
    return {
      id: entry.id,
      accountId: entry.accountId,
      balanceAmount: entry.balanceAmount.toString(),
      costAmount: entry.costAmount.toString(),
      balanceBefore: entry.balanceBefore.toString(),
      balanceAfter: entry.balanceAfter.toString(),
      costBefore: entry.costBefore.toString(),
      costAfter: entry.costAfter.toString(),
      averageCostBefore: entry.averageCostBefore.toString(),
      averageCostAfter: entry.averageCostAfter.toString(),
      createdAt: entry.createdAt
    };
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
