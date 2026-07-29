import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { IdBusinessV2RenewalFailureResolution } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { PrismaService } from '../../common/prisma/prisma.service';
import { IdBusinessV2BalanceCalculatorService } from '../balances/public-api';
import type { ResolveIdBusinessV2RenewalFailureDto } from './dto/resolve-id-business-v2-renewal-failure.dto';
import { IdBusinessV2RenewalSettlementOperations } from './id-business-v2-renewal-settlement-operations';
import { IdBusinessV2RenewalSettlementSupport } from './id-business-v2-renewal-settlement-support';
import { OPERATION_DETAIL_INCLUDE } from './id-business-v2-renewal-settlement-types';

@Injectable()
export class IdBusinessV2RenewalSettlementService {
  private readonly support: IdBusinessV2RenewalSettlementSupport;
  private readonly operations: IdBusinessV2RenewalSettlementOperations;

  constructor(
    private readonly prisma: PrismaService,
    private readonly balanceCalculator: IdBusinessV2BalanceCalculatorService
  ) {
    this.support = new IdBusinessV2RenewalSettlementSupport(prisma);
    this.operations = new IdBusinessV2RenewalSettlementOperations(
      prisma,
      balanceCalculator,
      this.support
    );
  }

  async settle(operationIdValue: string, operator?: AuthenticatedUser) {
    const operationId = this.support.normalizeUuid(operationIdValue);
    const startedAt = new Date();
    let idempotentReplay = false;

    try {
      await this.prisma.$transaction(async (tx) => {
        await this.support.lockOperation(tx, operationId);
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

        const evidence = this.support.parseEvidence(operation);
        const evidenceRecord = await tx.idBusinessV2RenewalEvidence.create({
          data: {
            operationId: operation.id,
            ...evidence
          }
        });

        if (operation.operationType === 'open') {
          await this.operations.settleOpen(tx, operation, evidence, operator);
        } else if (operation.operationType === 'cancel') {
          await this.operations.settleCancel(tx, operation, evidence, operator);
        } else {
          await this.operations.settleTopup(tx, operation);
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
            settlementMessage: this.support.successMessage(operation.operationType),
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
            remark: this.support.successMessage(operation.operationType)
          }
        });
      });
    } catch (error) {
      await this.support.recordSettlementFailure(operationId, startedAt, error);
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
    const operationId = this.support.normalizeUuid(operationIdValue);
    const reason = this.support.normalizeReason(dto.reason);
    const idempotencyKey = `renewal_failure:${this.support.normalizeIdempotencyKey(dto.idempotencyKey)}`;
    const actor = this.support.requireOperator(operator);

    await this.prisma.$transaction(async (tx) => {
      await this.support.lockOperation(tx, operationId);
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
        this.support.requireBalanceAdjustPermission(actor);
        await this.operations.reverseTopup(tx, operation, reason, actor);
        resolution = 'topup_reversed';
      } else if (operation.operationType === 'open') {
        await this.operations.releaseOpen(tx, operation, reason, actor);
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
    const operationId = this.support.normalizeUuid(operationIdValue);
    const operation = await this.prisma.idBusinessV2RenewalOperation.findUnique({
      where: { id: operationId },
      include: OPERATION_DETAIL_INCLUDE
    });
    if (!operation) {
      throw new NotFoundException('续费操作不存在');
    }
    return this.support.toDetail(operation);
  }
}
