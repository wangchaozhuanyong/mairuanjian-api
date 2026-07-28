import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { IdBusinessV2RenewalOperation } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { PrismaService } from '../../common/prisma/prisma.service';
import { IdBusinessV2ActivationStatusService } from '../activations/id-business-v2-activation-status.service';
import type { ConfirmIdBusinessV2GiftCardCreditDto } from '../gift-cards/dto/confirm-id-business-v2-gift-card-credit.dto';
import {
  type CreditTransactionHookContext,
  IdBusinessV2GiftCardCreditService
} from '../gift-cards/id-business-v2-gift-card-credit.service';
import { ACTIVE_RENEWAL_OPERATION_STATUSES } from './id-business-v2-renewal-operation.constants';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class IdBusinessV2RenewalTopupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activationStatusService: IdBusinessV2ActivationStatusService,
    private readonly giftCardCreditService: IdBusinessV2GiftCardCreditService
  ) {}

  async confirmCredit(
    activationIdValue: string,
    dto: ConfirmIdBusinessV2GiftCardCreditDto,
    operator?: AuthenticatedUser
  ) {
    const activationId = this.normalizeUuid(activationIdValue);
    const evaluatedAt = new Date();
    let renewalOperation: IdBusinessV2RenewalOperation | null = null;
    const activation = await this.prisma.idBusinessV2Activation.findFirst({
      where: {
        id: activationId,
        AND: [this.activationStatusService.buildRenewalWorkbenchWhere(evaluatedAt)]
      },
      select: {
        id: true,
        orderId: true,
        accountId: true,
        status: true,
        dueAt: true,
        order: {
          select: {
            orderNo: true
          }
        },
        account: {
          select: {
            appleIdMasked: true
          }
        }
      }
    });
    if (!activation) {
      throw new NotFoundException('续费记录不存在或已不在可处理范围');
    }

    const result = await this.giftCardCreditService.confirmCredit(
      activation.accountId,
      {
        ...dto,
        remark: this.buildRemark(dto.remark, activation.id, activation.order.orderNo)
      },
      operator,
      {
        source: 'renewal_workbench',
        activationId: activation.id,
        orderId: activation.orderId,
        orderNo: activation.order.orderNo
      },
      async (context) => {
        renewalOperation = await this.createWorkerOperation(context, activation.id, operator);
      }
    );
    if (!renewalOperation) {
      throw new ConflictException('礼品卡已入账，但 Apple Worker 操作未创建，事务已回滚');
    }

    return {
      ...result,
      operation: this.toOperationResponse(renewalOperation),
      renewal: {
        activationId: activation.id,
        orderId: activation.orderId,
        orderNo: activation.order.orderNo,
        accountId: activation.accountId,
        appleIdMasked: activation.account.appleIdMasked,
        dueAt: activation.dueAt,
        status: this.activationStatusService.resolve(
          activation.status,
          activation.dueAt,
          evaluatedAt
        )
      },
      executionBoundary: {
        systemLedgerCredited: true,
        appleOfficialTopupExecuted: false,
        appleWorkerRequired: true,
        workerOperationCreated: true,
        nextStep: 'waiting_apple_topup' as const
      }
    };
  }

  private async createWorkerOperation(
    context: CreditTransactionHookContext,
    activationId: string,
    operator?: AuthenticatedUser
  ) {
    const { tx, accountId, giftCardId } = context;
    const currentActivation = await tx.idBusinessV2Activation.findFirst({
      where: {
        id: activationId,
        accountId,
        AND: [this.activationStatusService.buildRenewalWorkbenchWhere(new Date())]
      },
      select: {
        id: true,
        orderId: true
      }
    });
    if (!currentActivation) {
      throw new ConflictException('续费记录已离开可处理范围，未创建 Apple 充值任务');
    }

    const existing = await tx.idBusinessV2RenewalOperation.findUnique({
      where: {
        giftCardId
      }
    });
    if (existing) {
      if (
        existing.sourceActivationId !== activationId ||
        existing.accountId !== accountId ||
        existing.operationType !== 'topup'
      ) {
        throw new ConflictException('该礼品卡已关联其他 Apple Worker 操作');
      }
      return existing;
    }

    const activeOperation = await tx.idBusinessV2RenewalOperation.findFirst({
      where: {
        accountId,
        status: {
          in: ACTIVE_RENEWAL_OPERATION_STATUSES
        }
      },
      select: {
        id: true
      }
    });
    if (activeOperation) {
      throw new ConflictException('该 ID 已有其他续费操作等待处理');
    }

    const operation = await tx.idBusinessV2RenewalOperation.create({
      data: {
        sourceActivationId: activationId,
        targetOrderId: null,
        giftCardId,
        accountId,
        operationType: 'topup',
        status: 'waiting_worker',
        idempotencyKey: `renewal_topup:${giftCardId}`,
        requestFingerprint: createHash('sha256')
          .update(JSON.stringify([activationId, accountId, giftCardId]))
          .digest('hex'),
        appleOfficialExecuted: false,
        createdByUserId: operator?.id,
        updatedByUserId: operator?.id
      }
    });

    await tx.auditLog.create({
      data: {
        userId: operator?.id,
        module: 'id_business_v2',
        action: 'id_business_v2.renewal.topup_worker.create',
        objectType: 'id_business_v2_renewal_operation',
        objectId: operation.id,
        afterData: {
          sourceActivationId: activationId,
          sourceOrderId: currentActivation.orderId,
          accountId,
          giftCardId,
          operationType: 'topup',
          status: 'waiting_worker',
          appleOfficialExecuted: false
        },
        remark: '创建 V2 Apple 礼品卡兑换任务，等待 Worker 执行'
      }
    });

    return operation;
  }

  private toOperationResponse(operation: IdBusinessV2RenewalOperation) {
    return {
      id: operation.id,
      sourceActivationId: operation.sourceActivationId,
      targetOrderId: operation.targetOrderId,
      giftCardId: operation.giftCardId,
      accountId: operation.accountId,
      operationType: operation.operationType,
      status: operation.status,
      appleOfficialExecuted: operation.appleOfficialExecuted,
      workerAttemptCount: operation.workerAttemptCount,
      workerMessage: operation.workerMessage,
      workerErrorCode: operation.workerErrorCode,
      workerStartedAt: operation.workerStartedAt,
      workerFinishedAt: operation.workerFinishedAt,
      createdAt: operation.createdAt,
      updatedAt: operation.updatedAt
    };
  }

  private normalizeUuid(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!UUID_PATTERN.test(normalized)) {
      throw new BadRequestException('续费记录格式无效');
    }
    return normalized;
  }

  private buildRemark(value: unknown, activationId: string, orderNo: string) {
    if (value !== undefined && value !== null && typeof value !== 'string') {
      throw new BadRequestException('备注格式无效');
    }
    const source = `续费工作台：${activationId} / ${orderNo}`;
    const remark = typeof value === 'string' ? value.trim() : '';
    return remark ? `${source}；${remark}` : source;
  }
}
