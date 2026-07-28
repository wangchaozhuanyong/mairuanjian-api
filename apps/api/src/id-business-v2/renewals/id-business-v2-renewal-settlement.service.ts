import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException
} from '@nestjs/common';
import { Prisma as PrismaNamespace } from '@prisma/client';
import type {
  IdBusinessV2AppleActionType,
  IdBusinessV2RenewalFailureResolution,
  Prisma
} from '@prisma/client';
import { createHash } from 'node:crypto';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { PrismaService } from '../../common/prisma/prisma.service';
import { IdBusinessV2BalanceCalculatorService } from '../balances/id-business-v2-balance-calculator.service';
import type { ResolveIdBusinessV2RenewalFailureDto } from './dto/resolve-id-business-v2-renewal-failure.dto';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;
const APPLE_HOST_PATTERN = /(^|\.)apple\.com$/i;
const MAX_SIGNED_AMOUNT = new PrismaNamespace.Decimal('99999999999999.9999');
const ROUNDING_MODE = PrismaNamespace.Decimal.ROUND_HALF_UP;

const OPERATION_DETAIL_INCLUDE = {
  sourceActivation: {
    include: {
      order: {
        select: {
          id: true,
          orderNo: true
        }
      },
      customer: {
        select: {
          id: true,
          name: true
        }
      },
      serviceOption: {
        select: {
          id: true,
          code: true,
          name: true
        }
      }
    }
  },
  targetOrder: {
    select: {
      id: true,
      orderNo: true,
      status: true,
      receivedAmount: true,
      platformFeeAmount: true,
      balanceAmount: true,
      balanceCostAmount: true,
      profitAmount: true,
      openedAt: true,
      dueAt: true,
      activation: {
        select: {
          id: true,
          status: true,
          autoRenewalStatus: true,
          autoRenewalChangedAt: true
        }
      }
    }
  },
  giftCard: {
    select: {
      id: true,
      codeMasked: true,
      faceValue: true,
      exchangeRate: true,
      costAmount: true,
      status: true
    }
  },
  account: {
    select: {
      id: true,
      appleIdMasked: true,
      currentBalance: true,
      balanceCostAmount: true
    }
  },
  evidence: true,
  failureResolvedBy: {
    select: {
      id: true,
      displayName: true
    }
  }
} satisfies Prisma.IdBusinessV2RenewalOperationInclude;

type OperationDetailRecord = Prisma.IdBusinessV2RenewalOperationGetPayload<{
  include: typeof OPERATION_DETAIL_INCLUDE;
}>;

interface NormalizedEvidence {
  actionType: IdBusinessV2AppleActionType;
  pageUrl: string;
  pageTitle: string | null;
  evidenceSummary: string;
  completedAt: Date;
  workerConfigFingerprint: string;
  payloadHash: string;
}

interface LockedAccount {
  id: string;
  appleIdMasked: string;
  currentBalance: PrismaNamespace.Decimal;
  balanceCostAmount: PrismaNamespace.Decimal;
  purchaseCost: PrismaNamespace.Decimal;
}

interface LockedGiftCard {
  id: string;
  accountId: string;
  codeMasked: string;
  faceValue: PrismaNamespace.Decimal;
  status: string;
}

@Injectable()
export class IdBusinessV2RenewalSettlementService {
  private readonly logger = new Logger(IdBusinessV2RenewalSettlementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly balanceCalculator: IdBusinessV2BalanceCalculatorService
  ) {}

  async settle(operationIdValue: string, operator?: AuthenticatedUser) {
    const operationId = this.normalizeUuid(operationIdValue);
    const startedAt = new Date();
    let idempotentReplay = false;

    try {
      await this.prisma.$transaction(async (tx) => {
        await this.lockOperation(tx, operationId);
        const operation = await tx.idBusinessV2RenewalOperation.findUnique({
          where: { id: operationId },
          include: OPERATION_DETAIL_INCLUDE
        });
        if (!operation) {
          throw new NotFoundException('续费操作不存在');
        }
        if (operation.status === 'completed') {
          if (!operation.evidence || !operation.settledAt) {
            throw new ConflictException('续费操作完成状态缺少不可变官网证据');
          }
          idempotentReplay = true;
          return;
        }
        if (
          operation.status !== 'external_succeeded_pending_settlement' ||
          !operation.appleOfficialExecuted
        ) {
          throw new ConflictException('只有取得 Apple 官网成功证据的操作可以结算');
        }

        const evidence = this.parseEvidence(operation);
        const evidenceRecord = await tx.idBusinessV2RenewalEvidence.create({
          data: {
            operationId: operation.id,
            ...evidence
          }
        });

        if (operation.operationType === 'open') {
          await this.settleOpen(tx, operation, evidence, operator);
        } else if (operation.operationType === 'cancel') {
          await this.settleCancel(tx, operation, evidence, operator);
        } else {
          await this.settleTopup(tx, operation);
        }

        const settledAt = new Date();
        await tx.idBusinessV2RenewalOperation.update({
          where: { id: operation.id },
          data: {
            status: 'completed',
            settlementAttemptCount: {
              increment: 1
            },
            settlementStartedAt: startedAt,
            settlementFinishedAt: settledAt,
            settlementErrorCode: null,
            settlementMessage: this.successMessage(operation.operationType),
            settledAt,
            updatedByUserId: operator?.id ?? operation.updatedByUserId
          }
        });

        await tx.auditLog.create({
          data: {
            userId: operator?.id,
            module: 'id_business_v2',
            action: 'id_business_v2.renewal.settlement.complete',
            objectType: 'id_business_v2_renewal_operation',
            objectId: operation.id,
            beforeData: {
              status: operation.status,
              settlementAttemptCount: operation.settlementAttemptCount
            },
            afterData: {
              status: 'completed',
              operationType: operation.operationType,
              appleOfficialExecuted: true,
              evidenceId: evidenceRecord.id,
              evidenceActionType: evidence.actionType,
              evidenceCompletedAt: evidence.completedAt,
              evidencePayloadHash: evidence.payloadHash,
              settledAt
            },
            remark: this.successMessage(operation.operationType)
          }
        });
      });
    } catch (error) {
      await this.recordSettlementFailure(operationId, startedAt, error);
      throw error;
    }

    return {
      ...(await this.getDetail(operationId)),
      idempotentReplay
    };
  }

  retrySettlement(operationIdValue: string, operator?: AuthenticatedUser) {
    return this.settle(operationIdValue, operator);
  }

  async resolveFailure(
    operationIdValue: string,
    dto: ResolveIdBusinessV2RenewalFailureDto,
    operator?: AuthenticatedUser
  ) {
    const operationId = this.normalizeUuid(operationIdValue);
    const reason = this.normalizeReason(dto.reason);
    const idempotencyKey = `renewal_failure:${this.normalizeIdempotencyKey(dto.idempotencyKey)}`;
    const actor = this.requireOperator(operator);

    await this.prisma.$transaction(async (tx) => {
      await this.lockOperation(tx, operationId);
      const operation = await tx.idBusinessV2RenewalOperation.findUnique({
        where: { id: operationId },
        include: OPERATION_DETAIL_INCLUDE
      });
      if (!operation) {
        throw new NotFoundException('续费操作不存在');
      }
      if (operation.status === 'cancelled') {
        if (
          operation.failureResolutionIdempotencyKey !== idempotencyKey ||
          operation.failureResolutionReason !== reason
        ) {
          throw new ConflictException('该失败操作已经使用其他原因处理');
        }
        return;
      }
      if (
        !['failed', 'waiting_manual', 'waiting_verification'].includes(operation.status) ||
        operation.appleOfficialExecuted ||
        operation.evidence
      ) {
        throw new ConflictException('只有未取得官网成功证据的失败、转人工或待验证操作可以关闭');
      }

      let resolution: IdBusinessV2RenewalFailureResolution;
      if (operation.operationType === 'topup') {
        this.requireBalanceAdjustPermission(actor);
        await this.reverseTopup(tx, operation, reason, actor);
        resolution = 'topup_reversed';
      } else if (operation.operationType === 'open') {
        await this.releaseOpen(tx, operation, reason, actor);
        resolution = 'open_released';
      } else {
        resolution = 'cancel_released';
      }

      const resolvedAt = new Date();
      await tx.idBusinessV2RenewalOperation.update({
        where: { id: operation.id },
        data: {
          status: 'cancelled',
          failureResolution: resolution,
          failureResolutionReason: reason,
          failureResolutionIdempotencyKey: idempotencyKey,
          failureResolvedAt: resolvedAt,
          failureResolvedByUserId: actor.id,
          updatedByUserId: actor.id
        }
      });
      await tx.auditLog.create({
        data: {
          userId: actor.id,
          module: 'id_business_v2',
          action: 'id_business_v2.renewal.failure.resolve',
          objectType: 'id_business_v2_renewal_operation',
          objectId: operation.id,
          beforeData: {
            status: operation.status,
            operationType: operation.operationType,
            workerErrorCode: operation.workerErrorCode,
            workerMessage: operation.workerMessage
          },
          afterData: {
            status: 'cancelled',
            resolution,
            reason,
            resolvedAt,
            targetOrderId: operation.targetOrderId,
            giftCardId: operation.giftCardId
          },
          remark: `V2 续费失败已真实处置：${reason}`
        }
      });
    });

    return this.getDetail(operationId);
  }

  async getDetail(operationIdValue: string) {
    const operationId = this.normalizeUuid(operationIdValue);
    const operation = await this.prisma.idBusinessV2RenewalOperation.findUnique({
      where: { id: operationId },
      include: OPERATION_DETAIL_INCLUDE
    });
    if (!operation) {
      throw new NotFoundException('续费操作不存在');
    }
    return this.toDetail(operation);
  }

  private async settleOpen(
    tx: Prisma.TransactionClient,
    operation: OperationDetailRecord,
    evidence: NormalizedEvidence,
    operator?: AuthenticatedUser
  ) {
    if (!operation.targetOrderId || !operation.targetOrder) {
      throw new ConflictException('续费开通操作缺少目标订单');
    }
    const account = await this.lockAccount(tx, operation.accountId);
    await this.lockOrder(tx, operation.targetOrderId);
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
        sortOrder: order.sortOrder,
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

  private async settleCancel(
    tx: Prisma.TransactionClient,
    operation: OperationDetailRecord,
    evidence: NormalizedEvidence,
    operator?: AuthenticatedUser
  ) {
    await this.lockActivation(tx, operation.sourceActivationId);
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

  private async settleTopup(tx: Prisma.TransactionClient, operation: OperationDetailRecord) {
    if (!operation.giftCardId) {
      throw new ConflictException('充值操作缺少礼品卡');
    }
    await this.lockAccount(tx, operation.accountId);
    const giftCard = await this.lockGiftCard(tx, operation.giftCardId);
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

  private async releaseOpen(
    tx: Prisma.TransactionClient,
    operation: OperationDetailRecord,
    reason: string,
    operator: AuthenticatedUser
  ) {
    if (!operation.targetOrderId) {
      throw new ConflictException('开通失败操作缺少目标订单');
    }
    await this.lockOrder(tx, operation.targetOrderId);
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
        remark: this.appendRemark(order.remark, `续费失败关闭：${reason}`)
      }
    });
  }

  private async reverseTopup(
    tx: Prisma.TransactionClient,
    operation: OperationDetailRecord,
    reason: string,
    operator: AuthenticatedUser
  ) {
    if (!operation.giftCardId) {
      throw new ConflictException('充值失败操作缺少礼品卡');
    }
    const account = await this.lockAccount(tx, operation.accountId);
    const giftCard = await this.lockGiftCard(tx, operation.giftCardId);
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

  private parseEvidence(operation: OperationDetailRecord): NormalizedEvidence {
    const root = this.toObject(operation.workerResultPayload);
    const evidence = this.toObject(root?.applePageEvidence);
    const expectedAction = this.expectedAction(operation.operationType);
    const actionType = this.readString(evidence?.actionType);
    const pageUrl = this.readString(evidence?.pageUrl);
    const pageTitle = this.readString(evidence?.pageTitle);
    const evidenceSummary = this.readString(evidence?.evidenceSummary);
    const completedAtValue = this.readString(evidence?.completedAt);
    const resultState = this.readString(evidence?.resultState);
    const taskType = this.readString(root?.taskType);
    const workerStatus = this.readString(root?.workerStatus);
    const payloadFingerprint = this.readString(root?.workerConfigFingerprint);

    if (
      workerStatus !== 'success' ||
      taskType !== expectedAction ||
      actionType !== expectedAction ||
      resultState !== 'completed'
    ) {
      throw new ConflictException('Apple Worker 成功证据的动作或结果状态不匹配');
    }
    if (
      !operation.workerConfigFingerprint ||
      payloadFingerprint !== operation.workerConfigFingerprint
    ) {
      throw new ConflictException('Apple Worker 成功证据的运行配置指纹不匹配');
    }
    const normalizedUrl = this.normalizeAppleUrl(pageUrl);
    if (!evidenceSummary || evidenceSummary.length > 500) {
      throw new ConflictException('Apple Worker 成功证据缺少页面结果摘要');
    }
    const completedAt = new Date(completedAtValue ?? '');
    if (!completedAtValue || Number.isNaN(completedAt.getTime())) {
      throw new ConflictException('Apple Worker 成功证据缺少有效完成时间');
    }
    if (completedAt.getTime() > Date.now() + 5 * 60_000) {
      throw new ConflictException('Apple Worker 成功证据完成时间晚于当前时间');
    }
    const hashPayload = {
      actionType: expectedAction,
      pageUrl: normalizedUrl,
      pageTitle: pageTitle?.slice(0, 240) || null,
      evidenceSummary: evidenceSummary.slice(0, 500),
      completedAt: completedAt.toISOString(),
      resultState: 'completed',
      workerConfigFingerprint: operation.workerConfigFingerprint
    };
    return {
      actionType: hashPayload.actionType,
      pageUrl: hashPayload.pageUrl,
      pageTitle: hashPayload.pageTitle,
      evidenceSummary: hashPayload.evidenceSummary,
      completedAt,
      workerConfigFingerprint: hashPayload.workerConfigFingerprint,
      payloadHash: createHash('sha256').update(JSON.stringify(hashPayload)).digest('hex')
    };
  }

  private async recordSettlementFailure(operationId: string, startedAt: Date, error: unknown) {
    const failure = this.toSafeSettlementFailure(error);
    try {
      await this.prisma.$transaction(async (tx) => {
        const updated = await tx.idBusinessV2RenewalOperation.updateMany({
          where: {
            id: operationId,
            status: 'external_succeeded_pending_settlement',
            appleOfficialExecuted: true
          },
          data: {
            settlementAttemptCount: {
              increment: 1
            },
            settlementStartedAt: startedAt,
            settlementFinishedAt: new Date(),
            settlementErrorCode: failure.code,
            settlementMessage: failure.message
          }
        });
        if (updated.count !== 1) return;
        await tx.auditLog.create({
          data: {
            module: 'id_business_v2',
            action: 'id_business_v2.renewal.settlement.failed',
            objectType: 'id_business_v2_renewal_operation',
            objectId: operationId,
            afterData: {
              status: 'external_succeeded_pending_settlement',
              settlementErrorCode: failure.code,
              settlementMessage: failure.message
            },
            remark: failure.message
          }
        });
      });
    } catch (recordError) {
      this.logger.error(
        `V2 renewal settlement failure metadata could not be recorded for ${operationId}: ${
          recordError instanceof Error ? recordError.message : 'unknown error'
        }`
      );
    }
  }

  private toSafeSettlementFailure(error: unknown) {
    if (
      error instanceof BadRequestException ||
      error instanceof ConflictException ||
      error instanceof NotFoundException
    ) {
      return {
        code: 'id_business_v2_settlement_validation_failed',
        message: error.message.slice(0, 1000)
      };
    }
    return {
      code: 'id_business_v2_settlement_internal_error',
      message: 'Apple 官网已成功，但系统结算发生内部错误，请查看服务日志后重试结算'
    };
  }

  private async lockOperation(tx: Prisma.TransactionClient, operationId: string) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>(PrismaNamespace.sql`
      SELECT "id"
      FROM "id_business_v2_renewal_operations"
      WHERE "id" = CAST(${operationId} AS UUID)
      FOR UPDATE
    `);
    if (!rows[0]) {
      throw new NotFoundException('续费操作不存在');
    }
  }

  private async lockAccount(tx: Prisma.TransactionClient, accountId: string) {
    const rows = await tx.$queryRaw<LockedAccount[]>(PrismaNamespace.sql`
      SELECT
        "id",
        "apple_id_masked" AS "appleIdMasked",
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
      throw new ConflictException('结算目标 ID 不存在、已停用或已删除');
    }
    return rows[0];
  }

  private async lockOrder(tx: Prisma.TransactionClient, orderId: string) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>(PrismaNamespace.sql`
      SELECT "id"
      FROM "id_business_v2_orders"
      WHERE "id" = CAST(${orderId} AS UUID)
      FOR UPDATE
    `);
    if (!rows[0]) {
      throw new ConflictException('续费目标订单不存在');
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
      throw new ConflictException('来源开通记录不存在');
    }
  }

  private async lockGiftCard(tx: Prisma.TransactionClient, giftCardId: string) {
    const rows = await tx.$queryRaw<LockedGiftCard[]>(PrismaNamespace.sql`
      SELECT
        "id",
        "account_id" AS "accountId",
        "code_masked" AS "codeMasked",
        "face_value" AS "faceValue",
        "status"
      FROM "id_business_v2_gift_cards"
      WHERE "id" = CAST(${giftCardId} AS UUID)
      FOR UPDATE
    `);
    if (!rows[0]) {
      throw new ConflictException('续费礼品卡不存在');
    }
    return rows[0];
  }

  private toDetail(operation: OperationDetailRecord) {
    return {
      id: operation.id,
      operationType: operation.operationType,
      status: operation.status,
      requestReason: operation.requestReason,
      appleOfficialExecuted: operation.appleOfficialExecuted,
      worker: {
        attemptCount: operation.workerAttemptCount,
        startedAt: operation.workerStartedAt,
        finishedAt: operation.workerFinishedAt,
        configFingerprint: operation.workerConfigFingerprint,
        errorCode: operation.workerErrorCode,
        message: operation.workerMessage
      },
      settlement: {
        attemptCount: operation.settlementAttemptCount,
        startedAt: operation.settlementStartedAt,
        finishedAt: operation.settlementFinishedAt,
        errorCode: operation.settlementErrorCode,
        message: operation.settlementMessage,
        settledAt: operation.settledAt
      },
      failureResolution: operation.failureResolution
        ? {
            type: operation.failureResolution,
            reason: operation.failureResolutionReason,
            resolvedAt: operation.failureResolvedAt,
            resolvedBy: operation.failureResolvedBy
          }
        : null,
      evidence: operation.evidence
        ? {
            id: operation.evidence.id,
            actionType: operation.evidence.actionType,
            pageUrl: operation.evidence.pageUrl,
            pageTitle: operation.evidence.pageTitle,
            evidenceSummary: operation.evidence.evidenceSummary,
            completedAt: operation.evidence.completedAt,
            workerConfigFingerprint: operation.evidence.workerConfigFingerprint,
            payloadHash: operation.evidence.payloadHash,
            createdAt: operation.evidence.createdAt
          }
        : null,
      source: {
        activationId: operation.sourceActivation.id,
        orderId: operation.sourceActivation.order.id,
        orderNo: operation.sourceActivation.order.orderNo,
        customer: operation.sourceActivation.customer,
        service: operation.sourceActivation.serviceOption,
        openedAt: operation.sourceActivation.openedAt,
        dueAt: operation.sourceActivation.dueAt,
        status: operation.sourceActivation.status,
        autoRenewalStatus: operation.sourceActivation.autoRenewalStatus,
        autoRenewalChangedAt: operation.sourceActivation.autoRenewalChangedAt
      },
      account: {
        id: operation.account.id,
        appleIdMasked: operation.account.appleIdMasked,
        currentBalance: operation.account.currentBalance.toString(),
        balanceCostAmount: operation.account.balanceCostAmount.toString()
      },
      targetOrder: operation.targetOrder
        ? {
            ...operation.targetOrder,
            activation: undefined,
            receivedAmount: operation.targetOrder.receivedAmount.toString(),
            platformFeeAmount: operation.targetOrder.platformFeeAmount.toString(),
            balanceAmount: operation.targetOrder.balanceAmount.toString(),
            balanceCostAmount: operation.targetOrder.balanceCostAmount.toString(),
            profitAmount: operation.targetOrder.profitAmount?.toString() ?? null
          }
        : null,
      resultActivation: operation.targetOrder?.activation ?? null,
      giftCard: operation.giftCard
        ? {
            ...operation.giftCard,
            faceValue: operation.giftCard.faceValue.toString(),
            exchangeRate: operation.giftCard.exchangeRate.toString(),
            costAmount: operation.giftCard.costAmount.toString()
          }
        : null,
      createdAt: operation.createdAt,
      updatedAt: operation.updatedAt
    };
  }

  private expectedAction(operationType: string): IdBusinessV2AppleActionType {
    if (operationType === 'topup') return 'topup';
    if (operationType === 'open') return 'open_subscription';
    return 'cancel_subscription';
  }

  private successMessage(operationType: string) {
    if (operationType === 'topup') return 'Apple 官网礼品卡兑换证据已核验';
    if (operationType === 'open') return 'Apple 官网开通成功，系统扣款和开通记录已结算';
    return 'Apple 官网自动续费已关闭，当前权益保留至原到期时间';
  }

  private normalizeAppleUrl(value: string | null) {
    if (!value) {
      throw new ConflictException('Apple Worker 成功证据缺少官网地址');
    }
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || !APPLE_HOST_PATTERN.test(url.hostname)) {
        throw new Error('not Apple');
      }
      url.username = '';
      url.password = '';
      url.search = '';
      url.hash = '';
      return url.toString();
    } catch {
      throw new ConflictException('Apple Worker 成功证据不是 Apple 官方 HTTPS 页面');
    }
  }

  private normalizeUuid(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!UUID_PATTERN.test(normalized)) {
      throw new BadRequestException('续费操作格式无效');
    }
    return normalized;
  }

  private normalizeReason(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (normalized.length < 2 || normalized.length > 500) {
      throw new BadRequestException('失败处理原因必须为 2 至 500 个字符');
    }
    return normalized;
  }

  private normalizeIdempotencyKey(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!IDEMPOTENCY_KEY_PATTERN.test(normalized)) {
      throw new BadRequestException('幂等键必须是 8 至 100 位字母、数字或 ._:-');
    }
    return normalized;
  }

  private requireOperator(operator?: AuthenticatedUser) {
    if (!operator) {
      throw new ForbiddenException('失败处置必须由已登录操作员执行');
    }
    return operator;
  }

  private requireBalanceAdjustPermission(operator: AuthenticatedUser) {
    if (
      !operator.roles.includes('admin') &&
      !operator.permissions.includes('apple.balance.adjust')
    ) {
      throw new ForbiddenException('充值失败冲销需要余额修正权限');
    }
  }

  private appendRemark(existing: string | null, value: string) {
    return existing ? `${existing}\n${value}` : value;
  }

  private toObject(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  }

  private readString(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }
}
