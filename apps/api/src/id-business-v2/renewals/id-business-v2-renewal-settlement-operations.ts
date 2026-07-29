import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma as PrismaNamespace } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/auth.types';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { IdBusinessV2BalanceCalculatorService } from '../balances/public-api';
import type {
  NormalizedEvidence,
  OperationDetailRecord
} from './id-business-v2-renewal-settlement-types';
import type { IdBusinessV2RenewalSettlementSupport } from './id-business-v2-renewal-settlement-support';

const MAX_SIGNED_AMOUNT = new PrismaNamespace.Decimal('99999999999999.9999');
const ROUNDING_MODE = PrismaNamespace.Decimal.ROUND_HALF_UP;

export class IdBusinessV2RenewalSettlementOperations {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balanceCalculator: IdBusinessV2BalanceCalculatorService,
    private readonly support: IdBusinessV2RenewalSettlementSupport
  ) {}

  async settleOpen(
    tx: Prisma.TransactionClient,
    operation: OperationDetailRecord,
    evidence: NormalizedEvidence,
    operator?: AuthenticatedUser
  ) {
    if (!operation.targetOrderId || !operation.targetOrder) {
      throw new ConflictException('续费开通操作缺少目标订单');
    }
    const account = await this.support.lockAccount(tx, operation.accountId);
    await this.support.lockOrder(tx, operation.targetOrderId);
    const order = await tx.idBusinessV2Order.findUnique({
      where: { id: operation.targetOrderId }
    });
    if (!order || order.deletedAt || order.status !== 'waiting_external') {
      throw new ConflictException('续费目标订单不是官网成功待结算状态');
    }
    if (
      order.accountId !== account.id ||
      operation.sourceActivation.accountId !== operation.accountId ||
      order.customerId !== operation.sourceActivation.customerId ||
      order.serviceOptionId !== operation.sourceActivation.serviceOptionId ||
      !order.openedAt ||
      !order.dueAt
    ) {
      throw new ConflictException('续费目标订单与来源开通记录不一致');
    }

    const [existingConsumption, existingReversal, existingActivation] = await Promise.all([
      tx.idBusinessV2BalanceLedger.findUnique({
        where: {
          orderId_entryType: {
            orderId: order.id,
            entryType: 'order_consumption'
          }
        }
      }),
      tx.idBusinessV2BalanceLedger.findUnique({
        where: {
          orderId_entryType: {
            orderId: order.id,
            entryType: 'order_consumption_reversal'
          }
        }
      }),
      tx.idBusinessV2Activation.findUnique({
        where: { orderId: order.id }
      })
    ]);
    if (existingConsumption || existingReversal || existingActivation) {
      throw new ConflictException('续费目标订单已有账务或开通记录，请人工核对');
    }

    const movement = this.balanceCalculator.calculateConsumption(
      {
        currentBalance: account.currentBalance,
        balanceCostAmount: account.balanceCostAmount
      },
      order.balanceAmount
    );
    const refundCostAmount = order.refundCostAmount ?? new PrismaNamespace.Decimal(0);
    const profitAmount = order.receivedAmount
      .minus(order.platformFeeAmount)
      .minus(movement.costAmount)
      .minus(refundCostAmount)
      .toDecimalPlaces(4, ROUNDING_MODE);
    if (profitAmount.abs().greaterThan(MAX_SIGNED_AMOUNT)) {
      throw new BadRequestException('续费订单利润数值超出数据库范围');
    }

    const ledger = await tx.idBusinessV2BalanceLedger.create({
      data: {
        accountId: account.id,
        orderId: order.id,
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
        idempotencyKey: `renewal_settlement:${operation.id}:consumption`,
        remark: `Apple 官网续费成功结算：${operation.id}`,
        createdByUserId: operator?.id ?? operation.createdByUserId
      }
    });
    await tx.idBusinessV2Account.update({
      where: { id: account.id },
      data: {
        currentBalance: movement.balanceAfter,
        balanceCostAmount: movement.costAfter,
        updatedByUserId: operator?.id ?? operation.updatedByUserId
      }
    });
    await tx.idBusinessV2Order.update({
      where: { id: order.id },
      data: {
        accountCostAmount: account.purchaseCost,
        balanceCostAmount: movement.costAmount,
        profitAmount,
        status: 'completed',
        statusChangedAt: new Date(),
        updatedByUserId: operator?.id ?? operation.updatedByUserId
      }
    });
    const activation = await tx.idBusinessV2Activation.create({
      data: {
        orderId: order.id,
        customerId: order.customerId,
        accountId: account.id,
        serviceOptionId: order.serviceOptionId,
        openedAt: order.openedAt,
        dueAt: order.dueAt,
        status: 'active',
        statusChangedAt: evidence.completedAt,
        autoRenewalStatus: 'enabled',
        autoRenewalChangedAt: evidence.completedAt,
        remark: order.remark,
        createdByUserId: operator?.id ?? operation.createdByUserId,
        updatedByUserId: operator?.id ?? operation.updatedByUserId
      }
    });
    await tx.auditLog.create({
      data: {
        userId: operator?.id,
        module: 'id_business_v2',
        action: 'id_business_v2.renewal.open.settle',
        objectType: 'id_business_v2_order',
        objectId: order.id,
        beforeData: {
          status: 'waiting_external',
          balance: movement.balanceBefore.toString(),
          balanceCostAmount: movement.costBefore.toString()
        },
        afterData: {
          status: 'completed',
          operationId: operation.id,
          activationId: activation.id,
          consumptionLedgerId: ledger.id,
          consumedBalance: movement.balanceAmount.toString(),
          consumedCost: movement.costAmount.toString(),
          balance: movement.balanceAfter.toString(),
          balanceCostAmount: movement.costAfter.toString(),
          profitAmount: profitAmount.toString()
        },
        remark: `Apple 官网成功后完成续费扣款与开通：${order.orderNo}`
      }
    });
  }

  async settleCancel(
    tx: Prisma.TransactionClient,
    operation: OperationDetailRecord,
    evidence: NormalizedEvidence,
    operator?: AuthenticatedUser
  ) {
    await this.support.lockActivation(tx, operation.sourceActivationId);
    const activation = await tx.idBusinessV2Activation.findUnique({
      where: { id: operation.sourceActivationId }
    });
    if (!activation || activation.accountId !== operation.accountId) {
      throw new ConflictException('取消操作与来源开通记录不一致');
    }
    await tx.idBusinessV2Activation.update({
      where: { id: activation.id },
      data: {
        autoRenewalStatus: 'disabled',
        autoRenewalChangedAt: evidence.completedAt,
        updatedByUserId: operator?.id ?? operation.updatedByUserId
      }
    });
    await tx.auditLog.create({
      data: {
        userId: operator?.id,
        module: 'id_business_v2',
        action: 'id_business_v2.renewal.cancel.settle',
        objectType: 'id_business_v2_activation',
        objectId: activation.id,
        beforeData: {
          status: activation.status,
          autoRenewalStatus: activation.autoRenewalStatus,
          dueAt: activation.dueAt
        },
        afterData: {
          status: activation.status,
          autoRenewalStatus: 'disabled',
          autoRenewalChangedAt: evidence.completedAt,
          dueAt: activation.dueAt,
          operationId: operation.id
        },
        remark: 'Apple 官网已关闭自动续费，当前权益保留至原到期时间'
      }
    });
  }

  async settleTopup(tx: Prisma.TransactionClient, operation: OperationDetailRecord) {
    if (!operation.giftCardId) {
      throw new ConflictException('充值操作缺少礼品卡');
    }
    await this.support.lockAccount(tx, operation.accountId);
    const giftCard = await this.support.lockGiftCard(tx, operation.giftCardId);
    if (giftCard.accountId !== operation.accountId || giftCard.status !== 'credited') {
      throw new ConflictException('礼品卡已被反向处理或所属 ID 不一致');
    }
    const [credit, reversal] = await Promise.all([
      tx.idBusinessV2BalanceLedger.findUnique({
        where: {
          giftCardId_entryType: {
            giftCardId: giftCard.id,
            entryType: 'gift_card_credit'
          }
        }
      }),
      tx.idBusinessV2BalanceLedger.findFirst({
        where: {
          giftCardId: giftCard.id,
          entryType: {
            in: ['gift_card_redeemed', 'gift_card_withdrawal']
          }
        }
      })
    ]);
    if (
      !credit ||
      reversal ||
      credit.accountId !== operation.accountId ||
      !credit.balanceAmount.equals(giftCard.faceValue)
    ) {
      throw new ConflictException('礼品卡系统入账证据不完整或已经撤销');
    }
  }

  async releaseOpen(
    tx: Prisma.TransactionClient,
    operation: OperationDetailRecord,
    reason: string,
    operator: AuthenticatedUser
  ) {
    if (!operation.targetOrderId) {
      throw new ConflictException('开通失败操作缺少目标订单');
    }
    await this.support.lockOrder(tx, operation.targetOrderId);
    const order = await tx.idBusinessV2Order.findUnique({
      where: { id: operation.targetOrderId }
    });
    if (!order || order.status !== 'waiting_external' || order.deletedAt) {
      throw new ConflictException('开通失败目标订单状态已变化，请人工核对');
    }
    const [ledger, activation] = await Promise.all([
      tx.idBusinessV2BalanceLedger.findFirst({
        where: { orderId: order.id }
      }),
      tx.idBusinessV2Activation.findUnique({
        where: { orderId: order.id }
      })
    ]);
    if (ledger || activation) {
      throw new ConflictException('开通失败目标订单已经产生账务或开通记录，不能直接释放');
    }
    await tx.idBusinessV2Order.update({
      where: { id: order.id },
      data: {
        status: 'failed',
        statusChangedAt: new Date(),
        updatedByUserId: operator.id,
        remark: this.support.appendRemark(order.remark, `续费失败关闭：${reason}`)
      }
    });
  }

  async reverseTopup(
    tx: Prisma.TransactionClient,
    operation: OperationDetailRecord,
    reason: string,
    operator: AuthenticatedUser
  ) {
    if (!operation.giftCardId) {
      throw new ConflictException('充值失败操作缺少礼品卡');
    }
    const account = await this.support.lockAccount(tx, operation.accountId);
    const giftCard = await this.support.lockGiftCard(tx, operation.giftCardId);
    if (giftCard.accountId !== account.id || giftCard.status !== 'credited') {
      throw new ConflictException('礼品卡已经处理或所属 ID 不一致');
    }
    const originalEntry = await tx.idBusinessV2BalanceLedger.findUnique({
      where: {
        giftCardId_entryType: {
          giftCardId: giftCard.id,
          entryType: 'gift_card_credit'
        }
      }
    });
    if (!originalEntry || originalEntry.accountId !== account.id) {
      throw new ConflictException('礼品卡缺少原入账流水，不能冲销');
    }
    const existingReversal = await tx.idBusinessV2BalanceLedger.findUnique({
      where: { reversalOfEntryId: originalEntry.id }
    });
    if (existingReversal) {
      throw new ConflictException('礼品卡原入账已经冲销');
    }
    const movement = this.balanceCalculator.calculateConsumption(
      {
        currentBalance: account.currentBalance,
        balanceCostAmount: account.balanceCostAmount
      },
      giftCard.faceValue
    );
    const ledger = await tx.idBusinessV2BalanceLedger.create({
      data: {
        accountId: account.id,
        giftCardId: giftCard.id,
        entryType: 'gift_card_withdrawal',
        direction: 'debit',
        balanceAmount: movement.balanceAmount,
        costAmount: movement.costAmount,
        balanceBefore: movement.balanceBefore,
        balanceAfter: movement.balanceAfter,
        costBefore: movement.costBefore,
        costAfter: movement.costAfter,
        averageCostBefore: movement.averageCostBefore,
        averageCostAfter: movement.averageCostAfter,
        reversalOfEntryId: originalEntry.id,
        idempotencyKey: `renewal_failure:${operation.id}:topup_reversal`,
        remark: reason,
        createdByUserId: operator.id
      }
    });
    await tx.idBusinessV2GiftCard.update({
      where: { id: giftCard.id },
      data: {
        status: 'withdrawn',
        statusChangedAt: new Date(),
        updatedByUserId: operator.id
      }
    });
    await tx.idBusinessV2Account.update({
      where: { id: account.id },
      data: {
        currentBalance: movement.balanceAfter,
        balanceCostAmount: movement.costAfter,
        updatedByUserId: operator.id
      }
    });
    await tx.auditLog.create({
      data: {
        userId: operator.id,
        module: 'id_business_v2',
        action: 'id_business_v2.renewal.topup.reverse_failed',
        objectType: 'id_business_v2_gift_card',
        objectId: giftCard.id,
        beforeData: {
          status: giftCard.status,
          balance: movement.balanceBefore.toString(),
          balanceCostAmount: movement.costBefore.toString()
        },
        afterData: {
          status: 'withdrawn',
          operationId: operation.id,
          codeMasked: giftCard.codeMasked,
          reversalLedgerId: ledger.id,
          reversedBalance: movement.balanceAmount.toString(),
          reversedCost: movement.costAmount.toString(),
          balance: movement.balanceAfter.toString(),
          balanceCostAmount: movement.costAfter.toString(),
          reason
        },
        remark: 'Apple 礼品卡兑换未成功，已真实冲销系统入账'
      }
    });
  }
}
