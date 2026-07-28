import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { IdBusinessV2AccountLockScope, Prisma as PrismaNamespace } from '@prisma/client';
import type {
  IdBusinessV2BalanceLedger,
  IdBusinessV2Order,
  IdBusinessV2OrderStatus,
  Prisma
} from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { FieldEncryptionService } from '../../common/crypto/field-encryption.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { IdBusinessV2BalanceCalculatorService } from '../balances/id-business-v2-balance-calculator.service';
import type { CancelIdBusinessV2OrderDto } from './dto/cancel-id-business-v2-order.dto';
import type { DeleteIdBusinessV2OrderDto } from './dto/delete-id-business-v2-order.dto';
import type { RefundIdBusinessV2OrderDto } from './dto/refund-id-business-v2-order.dto';
import type { UpdateIdBusinessV2OrderDto } from './dto/update-id-business-v2-order.dto';
import { IdBusinessV2OrderLockService } from './id-business-v2-order-lock.service';
import { IdBusinessV2OrdersService } from './id-business-v2-orders.service';

interface LockedAccountRow {
  id: string;
  appleIdMasked: string;
  currentBalance: PrismaNamespace.Decimal;
  balanceCostAmount: PrismaNamespace.Decimal;
}

interface LifecycleTransactionResult {
  orderId: string;
  reversalLedger: IdBusinessV2BalanceLedger | null;
  balanceRestored: boolean;
  lockReleased: boolean;
  idempotentReplay: boolean;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;
const DECIMAL_PATTERN = /^\d+(\.\d{1,4})?$/;
const MAX_AMOUNT = new PrismaNamespace.Decimal('99999999999999.9999');
const MAX_SORT_ORDER = 1_000_000;
const ROUNDING_MODE = PrismaNamespace.Decimal.ROUND_HALF_UP;
const FULLY_EDITABLE_STATUSES = new Set<IdBusinessV2OrderStatus>(['draft', 'pending']);
const EDITABLE_STATUSES = new Set<IdBusinessV2OrderStatus>([
  'draft',
  'pending',
  'processing',
  'completed',
  'failed'
]);
const CANCELLABLE_STATUSES = new Set<IdBusinessV2OrderStatus>([
  'draft',
  'pending',
  'processing',
  'failed'
]);
const REFUNDABLE_STATUSES = new Set<IdBusinessV2OrderStatus>(['processing', 'completed']);
const DELETABLE_STATUSES = new Set<IdBusinessV2OrderStatus>(['refunded', 'cancelled', 'failed']);

@Injectable()
export class IdBusinessV2OrderLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fieldEncryptionService: FieldEncryptionService,
    private readonly balanceCalculator: IdBusinessV2BalanceCalculatorService,
    private readonly orderLockService: IdBusinessV2OrderLockService,
    private readonly ordersService: IdBusinessV2OrdersService
  ) {}

  async update(
    orderIdValue: string,
    dto: UpdateIdBusinessV2OrderDto,
    operator?: AuthenticatedUser
  ) {
    const orderId = this.normalizeUuid(orderIdValue, '订单');
    const expectedUpdatedAt = this.normalizeDate(dto.expectedUpdatedAt, '订单版本');
    this.assertUpdateHasChanges(dto);

    try {
      await this.prisma.$transaction(async (tx) => {
        const order = await this.lockOrder(tx, orderId);
        if (order.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
          throw new ConflictException('订单已被其他操作修改，请刷新后重新编辑');
        }
        if (!EDITABLE_STATUSES.has(order.status)) {
          throw new ConflictException('当前订单状态不能修改');
        }

        const [consumption, activation, activeLock] = await Promise.all([
          this.findConsumption(tx, order.id),
          tx.idBusinessV2Activation.findUnique({
            where: {
              orderId: order.id
            },
            select: {
              id: true
            }
          }),
          tx.idBusinessV2AccountLock.findFirst({
            where: {
              orderId: order.id,
              status: 'active'
            },
            orderBy: {
              lockedAt: 'desc'
            }
          })
        ]);
        const coreFieldsRequested = this.hasCoreFieldChanges(dto);
        if (
          coreFieldsRequested &&
          (consumption || activation || !FULLY_EDITABLE_STATUSES.has(order.status))
        ) {
          throw new ConflictException('订单已有扣款或开通证据，不能修改客户、业务、ID 或消耗余额');
        }

        const customerId =
          dto.customerId === undefined
            ? order.customerId
            : this.normalizeUuid(dto.customerId, '客户');
        const serviceOptionId =
          dto.serviceOptionId === undefined
            ? order.serviceOptionId
            : this.normalizeUuid(dto.serviceOptionId, '业务');
        const accountId =
          dto.accountId === undefined
            ? order.accountId
            : this.normalizeUuid(dto.accountId, '使用 ID');
        if (!accountId) {
          throw new ConflictException('订单没有绑定 ID，不能修改');
        }
        const settlementPlatformOptionId =
          dto.settlementPlatformOptionId === undefined
            ? order.settlementPlatformOptionId
            : this.normalizeOptionalUuid(dto.settlementPlatformOptionId, '结算平台');
        const platformOrderNo =
          dto.platformOrderNo === undefined
            ? order.platformOrderNo
            : this.normalizeOptionalString(dto.platformOrderNo, '平台订单号', 160);
        if (platformOrderNo && !settlementPlatformOptionId) {
          throw new BadRequestException('填写平台订单号时必须选择结算平台');
        }

        const receivedAmount =
          dto.receivedAmount === undefined
            ? order.receivedAmount
            : this.normalizeAmount(dto.receivedAmount, '实收金额', true);
        const balanceAmount =
          dto.balanceAmount === undefined
            ? order.balanceAmount
            : this.normalizeAmount(dto.balanceAmount, '消耗余额', false);
        const openedAt =
          dto.openedAt === undefined
            ? order.openedAt
            : this.normalizeDate(dto.openedAt, '开通时间');
        const dueAt =
          dto.dueAt === undefined ? order.dueAt : this.normalizeDate(dto.dueAt, '到期时间');
        if (!openedAt || !dueAt) {
          throw new BadRequestException('开通时间和到期时间不能为空');
        }
        if (dueAt.getTime() <= openedAt.getTime()) {
          throw new BadRequestException('到期时间必须晚于开通时间');
        }

        const lockScope =
          dto.lockScope === undefined
            ? (activeLock?.lockScope ?? IdBusinessV2AccountLockScope.by_service)
            : this.normalizeLockScope(dto.lockScope);
        const reservationChanged =
          order.serviceOptionId !== serviceOptionId ||
          order.accountId !== accountId ||
          !order.balanceAmount.equals(balanceAmount) ||
          order.dueAt?.getTime() !== dueAt.getTime() ||
          activeLock?.lockScope !== lockScope;
        const lockSensitiveChanged = !consumption && reservationChanged;
        const consumedLockExpiryChanged =
          Boolean(consumption && activeLock) && order.dueAt?.getTime() !== dueAt.getTime();
        if (lockSensitiveChanged && dueAt.getTime() <= Date.now()) {
          throw new BadRequestException('重新锁定 ID 时到期时间必须晚于当前时间');
        }
        if (
          consumedLockExpiryChanged &&
          activeLock &&
          dueAt.getTime() <= activeLock.lockedAt.getTime()
        ) {
          throw new BadRequestException('锁定到期时间必须晚于原锁定时间');
        }

        await this.assertActiveCustomer(tx, customerId);
        await this.assertActiveService(tx, serviceOptionId);
        const settlementPlatform = await this.resolveSettlementPlatform(
          tx,
          settlementPlatformOptionId,
          settlementPlatformOptionId === order.settlementPlatformOptionId
        );
        const platformFeeAmount = this.calculatePlatformFee(receivedAmount, settlementPlatform);
        const profitAmount = consumption
          ? this.calculateProfit(
              receivedAmount,
              platformFeeAmount,
              order.balanceCostAmount,
              order.refundCostAmount
            )
          : null;
        const website = this.resolveWebsiteAccount(dto, order);
        const sortOrder =
          dto.sortOrder === undefined ? order.sortOrder : this.normalizeSortOrder(dto.sortOrder);
        const remark =
          dto.remark === undefined
            ? order.remark
            : this.normalizeOptionalString(dto.remark, '备注', 2000);

        let lockReleased = false;
        if (lockSensitiveChanged) {
          const release = await this.orderLockService.releaseOrderLockInTransaction(
            tx,
            order.id,
            '订单修改后重新匹配并锁定 ID',
            operator
          );
          lockReleased = release.released;
        }

        await tx.idBusinessV2Order.update({
          where: {
            id: order.id
          },
          data: {
            customerId,
            serviceOptionId,
            accountId,
            settlementPlatformOptionId,
            platformOrderNo,
            websiteAccountEncrypted: website.encrypted,
            websiteAccountHash: website.hash,
            websiteAccountMasked: website.masked,
            receivedAmount,
            platformFeeAmount,
            balanceAmount,
            profitAmount,
            openedAt,
            dueAt,
            sortOrder,
            remark,
            updatedByUserId: operator?.id
          }
        });

        if (activation && (dto.openedAt !== undefined || dto.dueAt !== undefined)) {
          await tx.idBusinessV2Activation.update({
            where: {
              orderId: order.id
            },
            data: {
              openedAt,
              dueAt,
              updatedByUserId: operator?.id
            }
          });
        }

        if (consumedLockExpiryChanged && activeLock) {
          await tx.idBusinessV2AccountLock.update({
            where: {
              id: activeLock.id
            },
            data: {
              expiresAt: dueAt
            }
          });
          await tx.auditLog.create({
            data: {
              userId: operator?.id,
              module: 'id_business_v2',
              action: 'id_business_v2.order_lock.update_expiry',
              objectType: 'id_business_v2_account_lock',
              objectId: activeLock.id,
              beforeData: {
                orderId: order.id,
                expiresAt: activeLock.expiresAt
              },
              afterData: {
                orderId: order.id,
                expiresAt: dueAt
              },
              remark: `修改已扣款订单锁到期时间：${order.orderNo}`
            }
          });
        }

        if (lockSensitiveChanged) {
          await this.orderLockService.reserveAccountForOrderInTransaction(
            tx,
            {
              orderId: order.id,
              accountId,
              expiresAt: dueAt,
              lockScope,
              reason: '订单修改后重新锁定'
            },
            operator
          );
        }

        await tx.auditLog.create({
          data: {
            userId: operator?.id,
            module: 'id_business_v2',
            action: 'id_business_v2.order.update',
            objectType: 'id_business_v2_order',
            objectId: order.id,
            beforeData: this.toOrderAuditSnapshot(order),
            afterData: {
              customerId,
              serviceOptionId,
              accountId,
              settlementPlatformOptionId,
              platformOrderNo,
              websiteAccountMasked: website.masked,
              receivedAmount: receivedAmount.toString(),
              platformFeeAmount: platformFeeAmount.toString(),
              balanceAmount: balanceAmount.toString(),
              profitAmount: profitAmount?.toString() ?? null,
              openedAt,
              dueAt,
              sortOrder,
              remark,
              lockScope,
              lockRecreated: lockSensitiveChanged,
              consumedLockExpiryUpdated: consumedLockExpiryChanged,
              previousLockReleased: lockReleased
            },
            remark: `修改 V2 订单：${order.orderNo}`
          }
        });
      });
    } catch (error) {
      this.rethrowWriteConflict(error, '平台订单号已存在或订单刚被其他请求修改');
    }

    return this.ordersService.get(orderId);
  }

  async cancel(
    orderIdValue: string,
    dto: CancelIdBusinessV2OrderDto,
    operator?: AuthenticatedUser
  ) {
    const orderId = this.normalizeUuid(orderIdValue, '订单');
    const reason = this.normalizeReason(dto.reason);
    const idempotencyKey = this.buildReversalIdempotencyKey(
      orderId,
      this.normalizeIdempotencyKey(dto.idempotencyKey)
    );

    const result = await this.runLifecycleTransaction(
      async (tx): Promise<LifecycleTransactionResult> => {
        const order = await this.lockOrder(tx, orderId);
        const existingReversal = await this.findReversal(tx, order.id);
        if (order.status === 'cancelled') {
          this.assertReversalReplay(existingReversal, idempotencyKey);
          return {
            orderId: order.id,
            reversalLedger: existingReversal,
            balanceRestored: Boolean(existingReversal),
            lockReleased: false,
            idempotentReplay: true
          };
        }
        if (!CANCELLABLE_STATUSES.has(order.status)) {
          throw new ConflictException('只有草稿、待处理、处理中或失败订单可以取消');
        }
        const activation = await tx.idBusinessV2Activation.findUnique({
          where: {
            orderId: order.id
          },
          select: {
            id: true
          }
        });
        if (activation) {
          throw new ConflictException('订单已有开通记录，不能取消；请按真实结果执行退款');
        }

        const consumption = await this.findConsumption(tx, order.id);
        if (order.status === 'processing' && !consumption) {
          throw new ConflictException('处理中订单缺少消费流水，不能直接取消');
        }
        if (existingReversal) {
          throw new ConflictException('订单消费已经撤销，请刷新后核对订单状态');
        }

        let reversalLedger: IdBusinessV2BalanceLedger | null = null;
        let balanceRestored = false;
        let profitAmount: PrismaNamespace.Decimal | null = null;
        if (consumption) {
          const restoration = await this.restoreConsumption(
            tx,
            order,
            consumption,
            idempotencyKey,
            `取消订单：${reason}`,
            operator
          );
          reversalLedger = restoration.ledger;
          balanceRestored = true;
          profitAmount = this.calculateProfit(
            order.receivedAmount,
            order.platformFeeAmount,
            new PrismaNamespace.Decimal(0),
            order.refundCostAmount
          );
        }

        const release = await this.orderLockService.releaseOrderLockInTransaction(
          tx,
          order.id,
          `订单取消：${reason}`,
          operator
        );
        const statusChangedAt = new Date();
        await tx.idBusinessV2Order.update({
          where: {
            id: order.id
          },
          data: {
            status: 'cancelled',
            statusChangedAt,
            balanceCostAmount: balanceRestored ? 0 : order.balanceCostAmount,
            profitAmount,
            updatedByUserId: operator?.id
          }
        });
        await this.writeLifecycleAudit(
          tx,
          'cancel',
          order,
          {
            status: 'cancelled',
            statusChangedAt,
            reason,
            balanceRestored,
            reversalLedgerId: reversalLedger?.id ?? null,
            profitAmount: profitAmount?.toString() ?? null,
            lockReleased: release.released
          },
          operator
        );
        return {
          orderId: order.id,
          reversalLedger,
          balanceRestored,
          lockReleased: release.released,
          idempotentReplay: false
        };
      },
      '订单已经取消或消费撤销正在并发处理，请刷新后核对'
    );

    return this.buildLifecycleResponse(result);
  }

  async refund(
    orderIdValue: string,
    dto: RefundIdBusinessV2OrderDto,
    operator?: AuthenticatedUser
  ) {
    const orderId = this.normalizeUuid(orderIdValue, '订单');
    const refundCostAmount = this.normalizeAmount(dto.refundCostAmount, '退款成本', true);
    const reason = this.normalizeReason(dto.reason);
    const restoreBalance = this.normalizeBoolean(dto.restoreBalance, '是否恢复余额');
    const idempotencyKey = this.buildReversalIdempotencyKey(
      orderId,
      this.normalizeIdempotencyKey(dto.idempotencyKey)
    );

    const result = await this.runLifecycleTransaction(
      async (tx): Promise<LifecycleTransactionResult> => {
        const order = await this.lockOrder(tx, orderId);
        const existingReversal = await this.findReversal(tx, order.id);
        if (order.status === 'refunded') {
          if (
            order.refundCostAmount === null ||
            !order.refundCostAmount.equals(refundCostAmount) ||
            Boolean(existingReversal) !== restoreBalance
          ) {
            throw new ConflictException('订单已经按其他退款内容处理，请刷新后核对');
          }
          this.assertReversalReplay(existingReversal, idempotencyKey);
          return {
            orderId: order.id,
            reversalLedger: existingReversal,
            balanceRestored: Boolean(existingReversal),
            lockReleased: false,
            idempotentReplay: true
          };
        }
        if (!REFUNDABLE_STATUSES.has(order.status)) {
          throw new ConflictException('只有处理中或已完成订单可以退款');
        }

        const consumption = await this.findConsumption(tx, order.id);
        if (!consumption) {
          throw new ConflictException('订单缺少真实消费流水，不能退款');
        }
        if (existingReversal) {
          throw new ConflictException('订单消费已经撤销，不能再次退款');
        }
        const activation = await tx.idBusinessV2Activation.findUnique({
          where: {
            orderId: order.id
          },
          select: {
            id: true
          }
        });
        if (restoreBalance && activation) {
          throw new ConflictException('订单已有开通记录，不能把 Apple 余额自动恢复');
        }

        let reversalLedger: IdBusinessV2BalanceLedger | null = null;
        if (restoreBalance) {
          const restoration = await this.restoreConsumption(
            tx,
            order,
            consumption,
            idempotencyKey,
            `订单退款并恢复余额：${reason}`,
            operator
          );
          reversalLedger = restoration.ledger;
        }
        const effectiveBalanceCost = restoreBalance
          ? new PrismaNamespace.Decimal(0)
          : order.balanceCostAmount;
        const profitAmount = this.calculateProfit(
          order.receivedAmount,
          order.platformFeeAmount,
          effectiveBalanceCost,
          refundCostAmount
        );
        const release = await this.orderLockService.releaseOrderLockInTransaction(
          tx,
          order.id,
          `订单退款：${reason}`,
          operator
        );
        const statusChangedAt = new Date();
        await tx.idBusinessV2Order.update({
          where: {
            id: order.id
          },
          data: {
            refundCostAmount,
            balanceCostAmount: effectiveBalanceCost,
            profitAmount,
            status: 'refunded',
            statusChangedAt,
            updatedByUserId: operator?.id
          }
        });
        await this.writeLifecycleAudit(
          tx,
          'refund',
          order,
          {
            status: 'refunded',
            statusChangedAt,
            reason,
            refundCostAmount: refundCostAmount.toString(),
            balanceRestored: restoreBalance,
            reversalLedgerId: reversalLedger?.id ?? null,
            balanceCostAmount: effectiveBalanceCost.toString(),
            profitAmount: profitAmount.toString(),
            lockReleased: release.released
          },
          operator
        );
        return {
          orderId: order.id,
          reversalLedger,
          balanceRestored: restoreBalance,
          lockReleased: release.released,
          idempotentReplay: false
        };
      },
      '订单已经退款或消费撤销正在并发处理，请刷新后核对'
    );

    return this.buildLifecycleResponse(result);
  }

  async remove(
    orderIdValue: string,
    dto: DeleteIdBusinessV2OrderDto,
    operator?: AuthenticatedUser
  ) {
    const orderId = this.normalizeUuid(orderIdValue, '订单');
    const reason = this.normalizeReason(dto.reason);

    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrder(tx, orderId, true);
      if (order.deletedAt) {
        return {
          deleted: true,
          idempotentReplay: true
        };
      }
      if (!DELETABLE_STATUSES.has(order.status)) {
        throw new ConflictException('只有已退款、已取消或失败订单可以删除');
      }

      const release = await this.orderLockService.releaseOrderLockInTransaction(
        tx,
        order.id,
        `订单软删除：${reason}`,
        operator
      );
      const deletedAt = new Date();
      await tx.idBusinessV2Order.update({
        where: {
          id: order.id
        },
        data: {
          deletedAt,
          updatedByUserId: operator?.id
        }
      });
      await this.writeLifecycleAudit(
        tx,
        'delete',
        order,
        {
          deletedAt,
          reason,
          lockReleased: release.released,
          dataPreserved: true
        },
        operator
      );
      return {
        deleted: true,
        idempotentReplay: false
      };
    });
  }

  private async runLifecycleTransaction<T>(
    callback: (tx: Prisma.TransactionClient) => Promise<T>,
    conflictMessage: string
  ) {
    try {
      return await this.prisma.$transaction(callback);
    } catch (error) {
      this.rethrowWriteConflict(error, conflictMessage);
    }
  }

  private async buildLifecycleResponse(result: LifecycleTransactionResult) {
    return {
      order: await this.ordersService.get(result.orderId),
      reversalLedger: result.reversalLedger
        ? this.toReversalLedgerResponse(result.reversalLedger)
        : null,
      balanceRestored: result.balanceRestored,
      lockReleased: result.lockReleased,
      idempotentReplay: result.idempotentReplay
    };
  }

  private async restoreConsumption(
    tx: Prisma.TransactionClient,
    order: IdBusinessV2Order,
    consumption: IdBusinessV2BalanceLedger,
    idempotencyKey: string,
    remark: string,
    operator?: AuthenticatedUser
  ) {
    if (!order.accountId || consumption.accountId !== order.accountId) {
      throw new ConflictException('订单消费流水与绑定 ID 不一致，不能恢复余额');
    }
    if (
      consumption.entryType !== 'order_consumption' ||
      consumption.direction !== 'debit' ||
      consumption.reversalOfEntryId !== null
    ) {
      throw new ConflictException('订单原消费流水证据无效，不能恢复余额');
    }

    const account = await this.lockAccount(tx, order.accountId);
    const movement = this.balanceCalculator.calculateReversalCredit(
      {
        currentBalance: account.currentBalance,
        balanceCostAmount: account.balanceCostAmount
      },
      consumption.balanceAmount,
      consumption.costAmount
    );
    const ledger = await tx.idBusinessV2BalanceLedger.create({
      data: {
        accountId: account.id,
        giftCardId: null,
        orderId: order.id,
        entryType: 'order_consumption_reversal',
        direction: 'credit',
        balanceAmount: movement.balanceAmount,
        costAmount: movement.costAmount,
        balanceBefore: movement.balanceBefore,
        balanceAfter: movement.balanceAfter,
        costBefore: movement.costBefore,
        costAfter: movement.costAfter,
        averageCostBefore: movement.averageCostBefore,
        averageCostAfter: movement.averageCostAfter,
        reversalOfEntryId: consumption.id,
        idempotencyKey,
        remark,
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
    return {
      account,
      ledger
    };
  }

  private async lockOrder(tx: Prisma.TransactionClient, orderId: string, includeDeleted = false) {
    const rows = includeDeleted
      ? await tx.$queryRaw<Array<{ id: string }>>(PrismaNamespace.sql`
          SELECT "id"
          FROM "id_business_v2_orders"
          WHERE "id" = CAST(${orderId} AS UUID)
          FOR UPDATE
        `)
      : await tx.$queryRaw<Array<{ id: string }>>(PrismaNamespace.sql`
          SELECT "id"
          FROM "id_business_v2_orders"
          WHERE
            "id" = CAST(${orderId} AS UUID)
            AND "deleted_at" IS NULL
          FOR UPDATE
        `);
    if (!rows[0]) {
      throw new NotFoundException('订单不存在或已删除');
    }
    const order = await tx.idBusinessV2Order.findUnique({
      where: {
        id: orderId
      }
    });
    if (!order || (!includeDeleted && order.deletedAt)) {
      throw new NotFoundException('订单不存在或已删除');
    }
    return order;
  }

  private async lockAccount(tx: Prisma.TransactionClient, accountId: string) {
    const rows = await tx.$queryRaw<LockedAccountRow[]>(PrismaNamespace.sql`
      SELECT
        "id",
        "apple_id_masked" AS "appleIdMasked",
        "current_balance" AS "currentBalance",
        "balance_cost_amount" AS "balanceCostAmount"
      FROM "id_business_v2_accounts"
      WHERE
        "id" = CAST(${accountId} AS UUID)
        AND "deleted_at" IS NULL
      FOR UPDATE
    `);
    const account = rows[0];
    if (!account) {
      throw new NotFoundException('订单绑定的 ID 不存在或已删除');
    }
    return account;
  }

  private findConsumption(tx: Prisma.TransactionClient, orderId: string) {
    return tx.idBusinessV2BalanceLedger.findUnique({
      where: {
        orderId_entryType: {
          orderId,
          entryType: 'order_consumption'
        }
      }
    });
  }

  private findReversal(tx: Prisma.TransactionClient, orderId: string) {
    return tx.idBusinessV2BalanceLedger.findUnique({
      where: {
        orderId_entryType: {
          orderId,
          entryType: 'order_consumption_reversal'
        }
      }
    });
  }

  private assertReversalReplay(reversal: IdBusinessV2BalanceLedger | null, idempotencyKey: string) {
    if (reversal && reversal.idempotencyKey !== idempotencyKey) {
      throw new ConflictException('订单已经使用其他请求撤销消费，请刷新后核对');
    }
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
        deletedAt: null
      },
      select: {
        id: true
      }
    });
    if (!service) {
      throw new BadRequestException('业务不存在或已停用');
    }
  }

  private async resolveSettlementPlatform(
    tx: Prisma.TransactionClient,
    platformId: string | null,
    allowDisabledExisting: boolean
  ) {
    if (!platformId) return null;
    const platform = await tx.idBusinessV2Option.findFirst({
      where: {
        id: platformId,
        type: 'settlement_platform',
        status: allowDisabledExisting ? undefined : 'active',
        deletedAt: null
      },
      select: {
        fixedFee: true,
        percentageFee: true
      }
    });
    if (!platform) {
      throw new BadRequestException('结算平台不存在、已停用或已删除');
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
    const fee = platform.fixedFee
      .plus(receivedAmount.mul(platform.percentageFee).div(100))
      .toDecimalPlaces(4, ROUNDING_MODE);
    if (fee.greaterThan(MAX_AMOUNT)) {
      throw new BadRequestException('平台手续费数值过大');
    }
    return fee;
  }

  private calculateProfit(
    receivedAmount: PrismaNamespace.Decimal,
    platformFeeAmount: PrismaNamespace.Decimal,
    balanceCostAmount: PrismaNamespace.Decimal,
    refundCostAmount: PrismaNamespace.Decimal | null
  ) {
    const profit = receivedAmount
      .minus(platformFeeAmount)
      .minus(balanceCostAmount)
      .minus(refundCostAmount ?? 0)
      .toDecimalPlaces(4, ROUNDING_MODE);
    if (profit.abs().greaterThan(MAX_AMOUNT)) {
      throw new BadRequestException('订单利润数值超出数据库范围');
    }
    return profit;
  }

  private resolveWebsiteAccount(dto: UpdateIdBusinessV2OrderDto, order: IdBusinessV2Order) {
    if (dto.clearWebsiteAccount && dto.websiteAccount !== undefined) {
      const normalized = this.normalizeOptionalString(dto.websiteAccount, '客户网站账号', 255);
      if (normalized) {
        throw new BadRequestException('清空网站账号时不能同时填写新账号');
      }
    }
    if (dto.clearWebsiteAccount) {
      return {
        encrypted: null,
        hash: null,
        masked: null
      };
    }
    if (dto.websiteAccount === undefined) {
      return {
        encrypted: order.websiteAccountEncrypted,
        hash: order.websiteAccountHash,
        masked: order.websiteAccountMasked
      };
    }
    const value = this.normalizeOptionalString(dto.websiteAccount, '客户网站账号', 255);
    return {
      encrypted: this.fieldEncryptionService.encrypt(value),
      hash: this.fieldEncryptionService.hash(value),
      masked: this.maskWebsiteAccount(value)
    };
  }

  private async writeLifecycleAudit(
    tx: Prisma.TransactionClient,
    action: 'cancel' | 'refund' | 'delete',
    order: IdBusinessV2Order,
    afterData: Prisma.InputJsonValue,
    operator?: AuthenticatedUser
  ) {
    const labels = {
      cancel: '取消',
      refund: '退款',
      delete: '软删除'
    };
    await tx.auditLog.create({
      data: {
        userId: operator?.id,
        module: 'id_business_v2',
        action: `id_business_v2.order.${action}`,
        objectType: 'id_business_v2_order',
        objectId: order.id,
        beforeData: this.toOrderAuditSnapshot(order),
        afterData,
        remark: `${labels[action]} V2 订单：${order.orderNo}`
      }
    });
  }

  private toOrderAuditSnapshot(order: IdBusinessV2Order): Prisma.InputJsonValue {
    return {
      orderNo: order.orderNo,
      customerId: order.customerId,
      serviceOptionId: order.serviceOptionId,
      accountId: order.accountId,
      settlementPlatformOptionId: order.settlementPlatformOptionId,
      platformOrderNo: order.platformOrderNo,
      websiteAccountMasked: order.websiteAccountMasked,
      receivedAmount: order.receivedAmount.toString(),
      platformFeeAmount: order.platformFeeAmount.toString(),
      accountCostAmount: order.accountCostAmount.toString(),
      balanceAmount: order.balanceAmount.toString(),
      balanceCostAmount: order.balanceCostAmount.toString(),
      refundCostAmount: order.refundCostAmount?.toString() ?? null,
      profitAmount: order.profitAmount?.toString() ?? null,
      openedAt: order.openedAt,
      dueAt: order.dueAt,
      sortOrder: order.sortOrder,
      remark: order.remark,
      status: order.status,
      statusChangedAt: order.statusChangedAt,
      deletedAt: order.deletedAt
    };
  }

  private toReversalLedgerResponse(entry: IdBusinessV2BalanceLedger) {
    return {
      id: entry.id,
      accountId: entry.accountId,
      entryType: entry.entryType,
      direction: entry.direction,
      balanceAmount: entry.balanceAmount.toString(),
      costAmount: entry.costAmount.toString(),
      balanceBefore: entry.balanceBefore.toString(),
      balanceAfter: entry.balanceAfter.toString(),
      costBefore: entry.costBefore.toString(),
      costAfter: entry.costAfter.toString(),
      averageCostBefore: entry.averageCostBefore.toString(),
      averageCostAfter: entry.averageCostAfter.toString(),
      reversalOfEntryId: entry.reversalOfEntryId,
      createdAt: entry.createdAt
    };
  }

  private assertUpdateHasChanges(dto: UpdateIdBusinessV2OrderDto) {
    const mutableKeys: Array<keyof UpdateIdBusinessV2OrderDto> = [
      'customerId',
      'serviceOptionId',
      'accountId',
      'settlementPlatformOptionId',
      'platformOrderNo',
      'websiteAccount',
      'clearWebsiteAccount',
      'receivedAmount',
      'balanceAmount',
      'openedAt',
      'dueAt',
      'lockScope',
      'sortOrder',
      'remark'
    ];
    if (!mutableKeys.some((key) => dto[key] !== undefined)) {
      throw new BadRequestException('至少填写一个需要修改的订单字段');
    }
  }

  private hasCoreFieldChanges(dto: UpdateIdBusinessV2OrderDto) {
    return [
      dto.customerId,
      dto.serviceOptionId,
      dto.accountId,
      dto.balanceAmount,
      dto.lockScope
    ].some((value) => value !== undefined);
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
    if (
      value === IdBusinessV2AccountLockScope.by_service ||
      value === IdBusinessV2AccountLockScope.global
    ) {
      return value;
    }
    throw new BadRequestException('锁定范围无效');
  }

  private normalizeSortOrder(value: unknown) {
    const sortOrder = Number(value);
    if (!Number.isInteger(sortOrder) || Math.abs(sortOrder) > MAX_SORT_ORDER) {
      throw new BadRequestException(`排序必须是 ${-MAX_SORT_ORDER} 到 ${MAX_SORT_ORDER} 的整数`);
    }
    return sortOrder;
  }

  private normalizeReason(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (normalized.length < 2 || normalized.length > 500) {
      throw new BadRequestException('操作原因必须为 2 至 500 个字符');
    }
    return normalized;
  }

  private normalizeBoolean(value: unknown, label: string) {
    if (value === undefined || value === null) return false;
    if (typeof value !== 'boolean') {
      throw new BadRequestException(`${label}格式无效`);
    }
    return value;
  }

  private normalizeIdempotencyKey(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!IDEMPOTENCY_KEY_PATTERN.test(normalized)) {
      throw new BadRequestException('幂等键必须是 8 至 100 位字母、数字或 ._:-');
    }
    return normalized;
  }

  private buildReversalIdempotencyKey(orderId: string, value: string) {
    return `order_reversal:${orderId}:${value}`;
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

  private rethrowWriteConflict(error: unknown, message: string): never {
    if (
      error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
      (error.code === 'P2002' || error.code === 'P2034')
    ) {
      throw new ConflictException(message);
    }
    throw error;
  }
}
