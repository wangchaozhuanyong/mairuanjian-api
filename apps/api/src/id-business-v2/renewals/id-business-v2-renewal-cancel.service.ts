import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { Prisma as PrismaNamespace } from '@prisma/client';
import type { IdBusinessV2RenewalOperation, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { PrismaService } from '../../common/prisma/prisma.service';
import { IdBusinessV2ActivationStatusService } from '../activations/id-business-v2-activation-status.service';
import type { CreateIdBusinessV2RenewalCancelRequestDto } from './dto/create-id-business-v2-renewal-cancel-request.dto';
import { ACTIVE_RENEWAL_OPERATION_STATUSES } from './id-business-v2-renewal-operation.constants';

interface NormalizedCancelRequest {
  reason: string;
  idempotencyKey: string;
  requestFingerprint: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,100}$/;

@Injectable()
export class IdBusinessV2RenewalCancelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activationStatusService: IdBusinessV2ActivationStatusService
  ) {}

  async create(
    activationIdValue: string,
    dto: CreateIdBusinessV2RenewalCancelRequestDto,
    operator?: AuthenticatedUser
  ) {
    const activationId = this.normalizeUuid(activationIdValue, '续费记录');
    const input = this.normalizeInput(activationId, dto);
    let transactionResult: {
      operation: IdBusinessV2RenewalOperation;
      idempotentReplay: boolean;
    };

    try {
      transactionResult = await this.prisma.$transaction(async (tx) => {
        const replay = await tx.idBusinessV2RenewalOperation.findUnique({
          where: {
            idempotencyKey: input.idempotencyKey
          }
        });
        if (replay) {
          this.assertReplayMatches(replay, activationId, input.requestFingerprint);
          return {
            operation: replay,
            idempotentReplay: true
          };
        }

        await this.lockActivation(tx, activationId);
        const evaluatedAt = new Date();
        const activation = await tx.idBusinessV2Activation.findFirst({
          where: {
            id: activationId,
            AND: [this.activationStatusService.buildRenewalWorkbenchWhere(evaluatedAt)]
          },
          include: {
            order: {
              select: {
                id: true,
                status: true,
                deletedAt: true
              }
            },
            account: {
              include: {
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
        if (!activation) {
          throw new NotFoundException('续费记录不存在或已不在可处理范围');
        }
        if (activation.order.status !== 'completed' || activation.order.deletedAt) {
          throw new ConflictException('原订单不是有效的已完成订单，不能创建取消续费请求');
        }

        const existingForSource = await tx.idBusinessV2RenewalOperation.findFirst({
          where: {
            sourceActivationId: activation.id,
            operationType: 'cancel'
          }
        });
        if (existingForSource) {
          throw new ConflictException('该续费记录已有取消续费请求，请刷新后核对');
        }

        await this.lockAccount(tx, activation.accountId);
        if (
          activation.account.recordStatus !== 'active' ||
          activation.account.deletedAt ||
          activation.account.statusOption.code !== 'normal' ||
          activation.account.statusOption.status !== 'active' ||
          activation.account.statusOption.deletedAt
        ) {
          throw new ConflictException('只有启用且状态正常的 ID 才能创建取消续费请求');
        }

        const [otherRenewal, otherLock] = await Promise.all([
          tx.idBusinessV2RenewalOperation.findFirst({
            where: {
              accountId: activation.accountId,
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
              accountId: activation.accountId,
              orderId: {
                not: activation.orderId
              },
              status: 'active',
              expiresAt: {
                gt: evaluatedAt
              }
            },
            select: {
              id: true
            }
          })
        ]);
        if (otherRenewal) {
          throw new ConflictException('该 ID 已有其他续费操作等待处理');
        }
        if (otherLock) {
          throw new ConflictException('该 ID 已被其他订单占用，请处理完成后再取消续费');
        }

        const operation = await tx.idBusinessV2RenewalOperation.create({
          data: {
            sourceActivationId: activation.id,
            targetOrderId: null,
            accountId: activation.accountId,
            operationType: 'cancel',
            status: 'waiting_worker',
            idempotencyKey: input.idempotencyKey,
            requestFingerprint: input.requestFingerprint,
            requestReason: input.reason,
            appleOfficialExecuted: false,
            createdByUserId: operator?.id,
            updatedByUserId: operator?.id
          }
        });

        await tx.auditLog.create({
          data: {
            userId: operator?.id,
            module: 'id_business_v2',
            action: 'id_business_v2.renewal.cancel_request.create',
            objectType: 'id_business_v2_renewal_operation',
            objectId: operation.id,
            afterData: {
              sourceActivationId: activation.id,
              sourceOrderId: activation.orderId,
              accountId: activation.accountId,
              appleIdMasked: activation.account.appleIdMasked,
              operationType: 'cancel',
              status: 'waiting_worker',
              requestReason: input.reason,
              appleOfficialExecuted: false,
              sourceActivationChanged: false,
              systemBalanceChanged: false
            },
            remark: '创建 V2 取消续费请求，等待 Apple 执行'
          }
        });

        return {
          operation,
          idempotentReplay: false
        };
      });
    } catch (error) {
      if (!this.isUniqueConstraintError(error)) throw error;
      const replay = await this.prisma.idBusinessV2RenewalOperation.findUnique({
        where: {
          idempotencyKey: input.idempotencyKey
        }
      });
      if (!replay) {
        throw new ConflictException('该续费记录或 ID 已有待处理操作，请刷新后核对');
      }
      this.assertReplayMatches(replay, activationId, input.requestFingerprint);
      transactionResult = {
        operation: replay,
        idempotentReplay: true
      };
    }

    return {
      operation: this.toOperationResponse(transactionResult.operation),
      idempotentReplay: transactionResult.idempotentReplay,
      executionBoundary: {
        cancellationRequestCreated: true,
        accountReservedByRenewalOperation: true,
        sourceActivationChanged: false,
        systemBalanceChanged: false,
        appleOfficialCancellationExecuted: false,
        appleWorkerRequired: true,
        nextStep: 'waiting_apple_cancellation' as const
      }
    };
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
    const rows = await tx.$queryRaw<Array<{ id: string }>>(PrismaNamespace.sql`
      SELECT "id"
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
  }

  private normalizeInput(
    activationId: string,
    dto: CreateIdBusinessV2RenewalCancelRequestDto
  ): NormalizedCancelRequest {
    const reason = this.normalizeReason(dto.reason);
    const idempotencyKey = `renewal_cancel:${this.normalizeIdempotencyKey(dto.idempotencyKey)}`;
    const requestFingerprint = createHash('sha256')
      .update(JSON.stringify([activationId, reason]))
      .digest('hex');
    return {
      reason,
      idempotencyKey,
      requestFingerprint
    };
  }

  private assertReplayMatches(
    operation: IdBusinessV2RenewalOperation,
    activationId: string,
    requestFingerprint: string
  ) {
    if (
      operation.sourceActivationId !== activationId ||
      operation.operationType !== 'cancel' ||
      operation.requestFingerprint !== requestFingerprint
    ) {
      throw new ConflictException('幂等键已用于其他取消续费内容，请刷新后重新提交');
    }
  }

  private normalizeUuid(value: unknown, label: string) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!UUID_PATTERN.test(normalized)) {
      throw new BadRequestException(`${label}格式无效`);
    }
    return normalized;
  }

  private normalizeReason(value: unknown) {
    if (typeof value !== 'string') {
      throw new BadRequestException('取消原因格式无效');
    }
    const normalized = value.trim();
    if (normalized.length < 2 || normalized.length > 2000) {
      throw new BadRequestException('取消原因必须是 2 至 2000 个字符');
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

  private toOperationResponse(operation: IdBusinessV2RenewalOperation) {
    return {
      id: operation.id,
      sourceActivationId: operation.sourceActivationId,
      targetOrderId: null,
      accountId: operation.accountId,
      operationType: operation.operationType,
      status: operation.status,
      requestReason: operation.requestReason,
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

  private isUniqueConstraintError(error: unknown) {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 'P2002'
    );
  }
}
