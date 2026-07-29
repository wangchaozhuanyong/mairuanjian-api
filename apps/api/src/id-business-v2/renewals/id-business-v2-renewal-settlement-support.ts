import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException
} from '@nestjs/common';
import { Prisma as PrismaNamespace } from '@prisma/client';
import type { IdBusinessV2AppleActionType, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { AuthenticatedUser } from '../../auth/auth.types';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type {
  NormalizedEvidence,
  OperationDetailRecord
} from './id-business-v2-renewal-settlement-types';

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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;
const APPLE_HOST_PATTERN = /(^|\.)apple\.com$/i;

export class IdBusinessV2RenewalSettlementSupport {
  private readonly logger = new Logger(IdBusinessV2RenewalSettlementSupport.name);

  constructor(private readonly prisma: PrismaService) {}

  parseEvidence(operation: OperationDetailRecord): NormalizedEvidence {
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

  async recordSettlementFailure(operationId: string, startedAt: Date, error: unknown) {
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

  toSafeSettlementFailure(error: unknown) {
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

  async lockOperation(tx: Prisma.TransactionClient, operationId: string) {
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

  async lockAccount(tx: Prisma.TransactionClient, accountId: string) {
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

  async lockOrder(tx: Prisma.TransactionClient, orderId: string) {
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

  async lockActivation(tx: Prisma.TransactionClient, activationId: string) {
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

  async lockGiftCard(tx: Prisma.TransactionClient, giftCardId: string) {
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

  toDetail(operation: OperationDetailRecord) {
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

  expectedAction(operationType: string): IdBusinessV2AppleActionType {
    if (operationType === 'topup') return 'topup';
    if (operationType === 'open') return 'open_subscription';
    return 'cancel_subscription';
  }

  successMessage(operationType: string) {
    if (operationType === 'topup') return 'Apple 官网礼品卡兑换证据已核验';
    if (operationType === 'open') return 'Apple 官网开通成功，系统扣款和开通记录已结算';
    return 'Apple 官网自动续费已关闭，当前权益保留至原到期时间';
  }

  normalizeAppleUrl(value: string | null) {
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

  normalizeUuid(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!UUID_PATTERN.test(normalized)) {
      throw new BadRequestException('续费操作格式无效');
    }
    return normalized;
  }

  normalizeReason(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (normalized.length < 2 || normalized.length > 500) {
      throw new BadRequestException('失败处理原因必须为 2 至 500 个字符');
    }
    return normalized;
  }

  normalizeIdempotencyKey(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!IDEMPOTENCY_KEY_PATTERN.test(normalized)) {
      throw new BadRequestException('幂等键必须是 8 至 100 位字母、数字或 ._:-');
    }
    return normalized;
  }

  requireOperator(operator?: AuthenticatedUser) {
    if (!operator) {
      throw new ForbiddenException('失败处置必须由已登录操作员执行');
    }
    return operator;
  }

  requireBalanceAdjustPermission(operator: AuthenticatedUser) {
    if (
      !operator.roles.includes('admin') &&
      !operator.permissions.includes('apple.balance.adjust')
    ) {
      throw new ForbiddenException('充值失败冲销需要余额修正权限');
    }
  }

  appendRemark(existing: string | null, value: string) {
    return existing ? `${existing}\n${value}` : value;
  }

  toObject(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  }

  readString(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }
}
