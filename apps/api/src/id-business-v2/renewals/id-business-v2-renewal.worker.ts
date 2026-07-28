import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit
} from '@nestjs/common';
import { Prisma as PrismaNamespace } from '@prisma/client';
import type {
  IdBusinessV2RenewalOperation,
  IdBusinessV2RenewalOperationStatus,
  Prisma
} from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { FieldEncryptionService } from '../../common/crypto/field-encryption.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  type IdBusinessV2AppleActionType,
  IdBusinessV2AppleActionWorkerClient,
  type IdBusinessV2AppleActionWorkerInput,
  type IdBusinessV2AppleActionWorkerResult
} from './id-business-v2-apple-action-worker.client';
import { IdBusinessV2RenewalSettlementService } from './id-business-v2-renewal-settlement.service';

const DEFAULT_INTERVAL_MS = 15_000;
const DEFAULT_BATCH_SIZE = 3;
const DEFAULT_STALE_PROCESSING_MS = 10 * 60_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUIRED_APPLE_ACTIONS = [
  {
    taskType: 'topup',
    operationType: 'topup'
  },
  {
    taskType: 'open_subscription',
    operationType: 'open'
  },
  {
    taskType: 'cancel_subscription',
    operationType: 'cancel'
  }
] as const satisfies ReadonlyArray<{
  taskType: IdBusinessV2AppleActionType;
  operationType: IdBusinessV2RenewalOperation['operationType'];
}>;

const WORKER_OPERATION_INCLUDE = {
  account: {
    include: {
      countryOption: {
        select: {
          code: true,
          name: true
        }
      },
      statusOption: {
        select: {
          code: true
        }
      }
    }
  },
  sourceActivation: {
    include: {
      order: {
        select: {
          id: true,
          websiteAccountEncrypted: true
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
    include: {
      serviceOption: {
        select: {
          id: true,
          code: true,
          name: true
        }
      }
    }
  },
  giftCard: {
    select: {
      id: true,
      codeEncrypted: true,
      codeMasked: true,
      faceValue: true
    }
  }
} satisfies Prisma.IdBusinessV2RenewalOperationInclude;

type WorkerOperation = Prisma.IdBusinessV2RenewalOperationGetPayload<{
  include: typeof WORKER_OPERATION_INCLUDE;
}>;

type RuntimeEvidenceAction = {
  taskType: IdBusinessV2AppleActionType;
  verified: boolean;
  operationId: string | null;
  evidenceId: string | null;
  completedAt: Date | null;
  workerConfigFingerprint: string | null;
};

@Injectable()
export class IdBusinessV2RenewalWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(IdBusinessV2RenewalWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private runtimeBlockedErrorCode: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryptionService: FieldEncryptionService,
    private readonly workerClient: IdBusinessV2AppleActionWorkerClient,
    private readonly settlementService: IdBusinessV2RenewalSettlementService
  ) {}

  onModuleInit() {
    if (process.env.CLOUDFLARE_WORKER === 'true') {
      this.logger.warn(
        'V2 renewal Apple worker loop disabled in Cloudflare Worker; operations remain available for manual handling'
      );
      return;
    }
    if (!this.workerClient.isWorkerLoopEnabled()) {
      this.logger.warn(
        'V2 renewal Apple worker disabled; new operations remain visible for manual handling'
      );
      return;
    }
    const intervalMs = this.getPositiveInteger(
      process.env.ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS,
      DEFAULT_INTERVAL_MS,
      1_000,
      600_000
    );
    this.timer = setInterval(() => {
      void this.runOnce();
    }, intervalMs);
    if (process.env.ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP !== 'false') {
      void this.runOnce();
    }
    this.logger.log(`V2 renewal Apple worker enabled, interval=${intervalMs}ms`);
  }

  onModuleDestroy() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  async getRuntimeStatus() {
    const runtime = this.workerClient.getRuntimeStatus();
    const [waitingWorker, processing, waitingVerification, waitingManual, failed] =
      await Promise.all([
        this.prisma.idBusinessV2RenewalOperation.count({
          where: { status: 'waiting_worker' }
        }),
        this.prisma.idBusinessV2RenewalOperation.count({
          where: { status: 'processing' }
        }),
        this.prisma.idBusinessV2RenewalOperation.count({
          where: { status: 'waiting_verification' }
        }),
        this.prisma.idBusinessV2RenewalOperation.count({
          where: { status: 'waiting_manual' }
        }),
        this.prisma.idBusinessV2RenewalOperation.count({
          where: { status: 'failed' }
        })
      ]);
    let evidenceQueryErrorCode: string | null = null;
    let evidenceActions = this.buildUnverifiedEvidenceActions();
    if (runtime.workerConfigFingerprint) {
      try {
        evidenceActions = await Promise.all(
          REQUIRED_APPLE_ACTIONS.map(async ({ taskType, operationType }) => {
            const evidence = await this.prisma.idBusinessV2RenewalEvidence.findFirst({
              where: {
                actionType: taskType,
                workerConfigFingerprint: runtime.workerConfigFingerprint!,
                operation: {
                  is: {
                    operationType,
                    status: 'completed',
                    appleOfficialExecuted: true,
                    workerConfigFingerprint: runtime.workerConfigFingerprint!,
                    settledAt: {
                      not: null
                    }
                  }
                }
              },
              select: {
                id: true,
                operationId: true,
                actionType: true,
                pageUrl: true,
                completedAt: true,
                workerConfigFingerprint: true
              },
              orderBy: [{ completedAt: 'desc' }, { id: 'desc' }]
            });
            const verified = Boolean(
              evidence &&
              evidence.actionType === taskType &&
              evidence.workerConfigFingerprint === runtime.workerConfigFingerprint &&
              this.isAppleOfficialHttpsPage(evidence.pageUrl)
            );
            return {
              taskType,
              verified,
              operationId: verified ? evidence!.operationId : null,
              evidenceId: verified ? evidence!.id : null,
              completedAt: verified ? evidence!.completedAt : null,
              workerConfigFingerprint: verified ? evidence!.workerConfigFingerprint : null
            };
          })
        );
      } catch (error) {
        evidenceQueryErrorCode = this.getSafeDatabaseErrorCode(error);
        this.logger.warn(`V2 renewal evidence readiness query failed (${evidenceQueryErrorCode})`);
      }
    } else {
      evidenceQueryErrorCode = 'worker_fingerprint_missing';
    }
    const verifiedCount = evidenceActions.filter((action) => action.verified).length;
    const allEvidenceVerified = verifiedCount === REQUIRED_APPLE_ACTIONS.length;
    return {
      ...runtime,
      queue: {
        waitingWorker,
        processing,
        waitingVerification,
        waitingManual,
        failed
      },
      evidence: {
        queryOk: evidenceQueryErrorCode === null,
        errorCode: evidenceQueryErrorCode,
        verifiedCount,
        requiredCount: REQUIRED_APPLE_ACTIONS.length,
        allVerified: allEvidenceVerified,
        actions: evidenceActions
      },
      workerLoopOperational: runtime.workerLoopEnabled && !this.runtimeBlockedErrorCode,
      runtimeBlockedErrorCode: this.runtimeBlockedErrorCode,
      productionAutomationReady:
        !this.runtimeBlockedErrorCode &&
        runtime.actions.every((action) => action.automaticReady) &&
        allEvidenceVerified,
      successBoundary:
        '只有当前 Worker 配置指纹下带匹配动作 Apple 官方页面证据且已完成本地结算的操作才计入真实自动化验证'
    };
  }

  async retry(operationIdValue: string, operator?: AuthenticatedUser) {
    const operationId = this.normalizeUuid(operationIdValue);
    if (!this.workerClient.isWorkerLoopEnabled()) {
      throw new ConflictException('V2 Apple Worker 当前未启用，不能重新排队');
    }
    if (this.runtimeBlockedErrorCode) {
      throw new ConflictException(
        `V2 Apple Worker 因数据库版本不匹配已停止（${this.runtimeBlockedErrorCode}）`
      );
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const operation = await tx.idBusinessV2RenewalOperation.findUnique({
        where: { id: operationId }
      });
      if (!operation) throw new NotFoundException('续费 Worker 操作不存在');
      if (operation.status !== 'waiting_manual' && operation.status !== 'failed') {
        throw new ConflictException('只有转人工或失败的操作可以直接重新排队');
      }

      const updated = await tx.idBusinessV2RenewalOperation.update({
        where: { id: operationId },
        data: {
          status: 'waiting_worker',
          appleOfficialExecuted: false,
          workerStartedAt: null,
          workerFinishedAt: null,
          workerConfigFingerprint: null,
          workerErrorCode: null,
          workerMessage: '操作员已重新排队，等待 Apple Worker',
          workerResultPayload: PrismaNamespace.DbNull,
          updatedByUserId: operator?.id
        }
      });
      await tx.auditLog.create({
        data: {
          userId: operator?.id,
          module: 'id_business_v2',
          action: 'id_business_v2.renewal.worker.retry',
          objectType: 'id_business_v2_renewal_operation',
          objectId: operation.id,
          beforeData: {
            status: operation.status,
            workerAttemptCount: operation.workerAttemptCount,
            workerErrorCode: operation.workerErrorCode
          },
          afterData: {
            status: updated.status,
            workerAttemptCount: updated.workerAttemptCount,
            appleOfficialExecuted: false
          },
          remark: 'V2 续费 Apple Worker 操作重新排队'
        }
      });
      return updated;
    });
    void this.runOnce();
    return this.toPublicOperation(result);
  }

  async runOnce() {
    if (this.running || this.runtimeBlockedErrorCode || !this.workerClient.isWorkerLoopEnabled()) {
      return;
    }
    this.running = true;
    try {
      await this.recoverStaleProcessing();
      const operations = await this.prisma.idBusinessV2RenewalOperation.findMany({
        where: {
          status: 'waiting_worker'
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: this.getPositiveInteger(
          process.env.ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH,
          DEFAULT_BATCH_SIZE,
          1,
          20
        )
      });
      for (const operation of operations) {
        await this.runOperation(operation.id).catch((error) => {
          this.logger.error(
            error instanceof Error
              ? `V2 renewal operation ${operation.id}: ${error.message}`
              : `V2 renewal operation ${operation.id} failed`
          );
        });
      }
    } catch (error) {
      const errorCode = this.getSafeDatabaseErrorCode(error);
      if (errorCode === 'database_query_P2021' || errorCode === 'database_query_P2022') {
        this.runtimeBlockedErrorCode = errorCode;
        if (this.timer) {
          clearInterval(this.timer);
          this.timer = null;
        }
        this.logger.error(
          `V2 renewal Apple worker stopped because required database migrations are missing (${errorCode})`
        );
      } else {
        this.logger.error(`V2 renewal Apple worker cycle failed (${errorCode})`);
      }
    } finally {
      this.running = false;
    }
  }

  private async runOperation(operationId: string) {
    const startedAt = new Date();
    const claimed = await this.prisma.idBusinessV2RenewalOperation.updateMany({
      where: {
        id: operationId,
        status: 'waiting_worker'
      },
      data: {
        status: 'processing',
        appleOfficialExecuted: false,
        workerAttemptCount: {
          increment: 1
        },
        workerStartedAt: startedAt,
        workerFinishedAt: null,
        workerConfigFingerprint: null,
        workerErrorCode: null,
        workerMessage: 'Apple Worker 正在执行',
        workerResultPayload: PrismaNamespace.DbNull
      }
    });
    if (claimed.count !== 1) return;

    const operation = await this.prisma.idBusinessV2RenewalOperation.findUnique({
      where: { id: operationId },
      include: WORKER_OPERATION_INCLUDE
    });
    if (!operation) return;

    const prepared = this.prepareWorkerInput(operation);
    if ('result' in prepared) {
      await this.finishOperation(operation, prepared.result);
      return;
    }
    const result = await this.workerClient.execute(prepared.input);
    await this.finishOperation(operation, result);
  }

  private prepareWorkerInput(
    operation: WorkerOperation
  ):
    | { input: IdBusinessV2AppleActionWorkerInput }
    | { result: IdBusinessV2AppleActionWorkerResult } {
    const runtime = this.workerClient.getRuntimeStatus();
    const workerConfigFingerprint = runtime.workerConfigFingerprint ?? `sha256:${'0'.repeat(64)}`;
    const appleId = this.decrypt(operation.account.appleIdEncrypted);
    const password = this.decrypt(operation.account.passwordEncrypted);
    if (!appleId || !password) {
      return {
        result: {
          status: 'manual_required',
          message: 'ID 未保存可用的 Apple ID 或密码，已转人工处理',
          errorCode: 'id_business_v2_apple_credentials_missing',
          workerConfigFingerprint,
          resultPayload: {
            source: 'id_business_v2_renewal_worker',
            workerStatus: 'manual_required'
          },
          applePageEvidence: null
        }
      };
    }

    const mapped = this.mapOperationInput(operation);
    if ('result' in mapped) return mapped;
    return {
      input: {
        operationId: operation.id,
        taskType: mapped.taskType,
        appleAccount: {
          id: operation.account.id,
          appleId,
          password,
          region: operation.account.countryOption.code,
          currency: operation.account.countryOption.code === 'US' ? 'USD' : 'UNKNOWN',
          currentBalance: operation.account.currentBalance.toString(),
          status: operation.account.statusOption.code
        },
        refs: {
          activationId: operation.sourceActivationId,
          orderId: operation.targetOrderId,
          giftCardId: operation.giftCardId
        },
        inputPayload: mapped.inputPayload
      }
    };
  }

  private mapOperationInput(operation: WorkerOperation):
    | {
        taskType: IdBusinessV2AppleActionType;
        inputPayload: Record<string, unknown>;
      }
    | { result: IdBusinessV2AppleActionWorkerResult } {
    const runtime = this.workerClient.getRuntimeStatus();
    const workerConfigFingerprint = runtime.workerConfigFingerprint ?? `sha256:${'0'.repeat(64)}`;

    if (operation.operationType === 'topup') {
      const giftCardCode = this.decrypt(operation.giftCard?.codeEncrypted);
      if (!operation.giftCard || !giftCardCode) {
        return {
          result: this.buildInvalidOperationResult(
            workerConfigFingerprint,
            '充值操作缺少可用礼品卡资料',
            'id_business_v2_topup_gift_card_missing'
          )
        };
      }
      const safetyResult = this.checkAmountSafetyLimit(
        operation.giftCard.faceValue,
        'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE',
        '充值礼品卡面值',
        'id_business_v2_topup'
      );
      if (safetyResult) {
        return {
          result: {
            ...safetyResult,
            workerConfigFingerprint
          }
        };
      }
      return {
        taskType: 'topup',
        inputPayload: {
          confirmTopupAutomation: true,
          giftCardCode,
          faceValue: operation.giftCard.faceValue.toString(),
          giftCardId: operation.giftCard.id
        }
      };
    }

    if (operation.operationType === 'open') {
      const websiteAccount = this.decrypt(operation.targetOrder?.websiteAccountEncrypted);
      if (
        !operation.targetOrder ||
        !operation.targetOrder.openedAt ||
        !operation.targetOrder.dueAt
      ) {
        return {
          result: this.buildInvalidOperationResult(
            workerConfigFingerprint,
            '开通操作缺少目标订单或开通周期',
            'id_business_v2_open_target_order_missing'
          )
        };
      }
      const safetyResult = this.checkAmountSafetyLimit(
        operation.targetOrder.balanceAmount,
        'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT',
        '开通消耗余额',
        'id_business_v2_open'
      );
      if (safetyResult) {
        return {
          result: {
            ...safetyResult,
            workerConfigFingerprint
          }
        };
      }
      return {
        taskType: 'open_subscription',
        inputPayload: {
          confirmOpenSubscriptionAutomation: true,
          websiteAccount,
          serviceCode: operation.targetOrder.serviceOption.code,
          serviceName: operation.targetOrder.serviceOption.name,
          balanceAmount: operation.targetOrder.balanceAmount.toString(),
          openedAt: operation.targetOrder.openedAt.toISOString(),
          dueAt: operation.targetOrder.dueAt.toISOString()
        }
      };
    }

    return {
      taskType: 'cancel_subscription',
      inputPayload: {
        confirmCancelSubscriptionAutomation: true,
        reason: operation.requestReason,
        serviceCode: operation.sourceActivation.serviceOption.code,
        serviceName: operation.sourceActivation.serviceOption.name,
        sourceOrderId: operation.sourceActivation.order.id
      }
    };
  }

  private checkAmountSafetyLimit(
    amount: PrismaNamespace.Decimal,
    envKey: string,
    label: string,
    errorCodePrefix: string
  ): Omit<IdBusinessV2AppleActionWorkerResult, 'workerConfigFingerprint'> | null {
    const rawLimit = process.env[envKey]?.trim();
    if (!rawLimit) {
      return this.buildManualOperationResult(
        `${label}自动执行上限未配置，已转人工处理`,
        `${errorCodePrefix}_safety_limit_missing`
      );
    }

    let limit: PrismaNamespace.Decimal;
    try {
      limit = new PrismaNamespace.Decimal(rawLimit);
    } catch {
      return this.buildManualOperationResult(
        `${label}自动执行上限配置无效，已转人工处理`,
        `${errorCodePrefix}_safety_limit_invalid`
      );
    }
    if (!limit.isFinite() || limit.lessThanOrEqualTo(0) || limit.decimalPlaces() > 4) {
      return this.buildManualOperationResult(
        `${label}自动执行上限配置无效，已转人工处理`,
        `${errorCodePrefix}_safety_limit_invalid`
      );
    }
    if (amount.greaterThan(limit)) {
      return this.buildManualOperationResult(
        `${label}超过自动执行上限，已转人工处理`,
        `${errorCodePrefix}_safety_limit_exceeded`
      );
    }
    return null;
  }

  private buildManualOperationResult(
    message: string,
    errorCode: string
  ): Omit<IdBusinessV2AppleActionWorkerResult, 'workerConfigFingerprint'> {
    return {
      status: 'manual_required',
      message,
      errorCode,
      resultPayload: {
        source: 'id_business_v2_renewal_worker',
        workerStatus: 'manual_required'
      },
      applePageEvidence: null
    };
  }

  private buildInvalidOperationResult(
    workerConfigFingerprint: string,
    message: string,
    errorCode: string
  ): IdBusinessV2AppleActionWorkerResult {
    return {
      status: 'failed',
      message,
      errorCode,
      workerConfigFingerprint,
      resultPayload: {
        source: 'id_business_v2_renewal_worker',
        workerStatus: 'failed'
      },
      applePageEvidence: null
    };
  }

  private async finishOperation(
    operation: WorkerOperation,
    result: IdBusinessV2AppleActionWorkerResult
  ) {
    const status = this.mapWorkerStatus(result);
    const finishedAt = new Date();
    const resultPayload = this.toJsonObject({
      source: 'id_business_v2_renewal_worker',
      taskType: this.mapTaskType(operation),
      workerStatus: result.status,
      workerConfigFingerprint: result.workerConfigFingerprint,
      message: result.message,
      applePageEvidence: result.applePageEvidence,
      workerPayload: result.resultPayload
    });
    const persisted = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.idBusinessV2RenewalOperation.updateMany({
        where: {
          id: operation.id,
          status: 'processing'
        },
        data: {
          status,
          appleOfficialExecuted: result.status === 'success',
          workerFinishedAt: finishedAt,
          workerConfigFingerprint: result.workerConfigFingerprint,
          workerErrorCode: result.errorCode,
          workerMessage: result.message,
          workerResultPayload: resultPayload
        }
      });
      if (updated.count !== 1) return false;
      await tx.auditLog.create({
        data: {
          module: 'id_business_v2',
          action: 'id_business_v2.renewal.worker.result',
          objectType: 'id_business_v2_renewal_operation',
          objectId: operation.id,
          afterData: {
            operationType: operation.operationType,
            status,
            appleOfficialExecuted: result.status === 'success',
            workerAttemptCount: operation.workerAttemptCount,
            workerConfigFingerprint: result.workerConfigFingerprint,
            workerErrorCode: result.errorCode,
            applePageEvidence: result.applePageEvidence
          },
          remark:
            result.status === 'success'
              ? 'Apple Worker 返回官网成功证据，已提交自动结算'
              : result.message
        }
      });
      return true;
    });
    if (persisted && result.status === 'success') {
      await this.settlementService.settle(operation.id).catch((error) => {
        this.logger.error(
          error instanceof Error
            ? `V2 renewal settlement ${operation.id}: ${error.message}`
            : `V2 renewal settlement ${operation.id} failed`
        );
      });
    }
  }

  private mapWorkerStatus(
    result: IdBusinessV2AppleActionWorkerResult
  ): IdBusinessV2RenewalOperationStatus {
    if (result.status === 'success') return 'external_succeeded_pending_settlement';
    if (result.status === 'failed') return 'failed';
    const value = `${result.errorCode ?? ''} ${result.message}`.toLowerCase();
    if (
      /verification|manual[_ .-]?input|captcha|challenge|two.factor|trusted.device|sign.in|验证码|一次性验证|设备确认/.test(
        value
      )
    ) {
      return 'waiting_verification';
    }
    return 'waiting_manual';
  }

  private mapTaskType(operation: Pick<IdBusinessV2RenewalOperation, 'operationType'>) {
    if (operation.operationType === 'topup') return 'topup';
    if (operation.operationType === 'open') return 'open_subscription';
    return 'cancel_subscription';
  }

  private async recoverStaleProcessing() {
    const staleBefore = new Date(
      Date.now() -
        this.getPositiveInteger(
          process.env.ID_BUSINESS_V2_APPLE_WORKER_STALE_MS,
          DEFAULT_STALE_PROCESSING_MS,
          60_000,
          24 * 60 * 60_000
        )
    );
    await this.prisma.idBusinessV2RenewalOperation.updateMany({
      where: {
        status: 'processing',
        workerStartedAt: {
          lt: staleBefore
        }
      },
      data: {
        status: 'waiting_worker',
        appleOfficialExecuted: false,
        workerStartedAt: null,
        workerFinishedAt: null,
        workerConfigFingerprint: null,
        workerErrorCode: 'id_business_v2_worker_stale_recovered',
        workerMessage: '检测到上一轮 Worker 中断，任务已重新排队',
        workerResultPayload: PrismaNamespace.DbNull
      }
    });
  }

  private toPublicOperation(operation: IdBusinessV2RenewalOperation) {
    return {
      id: operation.id,
      operationType: operation.operationType,
      status: operation.status,
      appleOfficialExecuted: operation.appleOfficialExecuted,
      workerAttemptCount: operation.workerAttemptCount,
      workerMessage: operation.workerMessage,
      workerErrorCode: operation.workerErrorCode,
      workerStartedAt: operation.workerStartedAt,
      workerFinishedAt: operation.workerFinishedAt,
      updatedAt: operation.updatedAt
    };
  }

  private decrypt(value: string | null | undefined) {
    try {
      return this.encryptionService.decrypt(value);
    } catch {
      return null;
    }
  }

  private isAppleOfficialHttpsPage(value: string) {
    try {
      const url = new URL(value);
      const hostname = url.hostname.toLowerCase();
      return (
        url.protocol === 'https:' && (hostname === 'apple.com' || hostname.endsWith('.apple.com'))
      );
    } catch {
      return false;
    }
  }

  private buildUnverifiedEvidenceActions(): RuntimeEvidenceAction[] {
    return REQUIRED_APPLE_ACTIONS.map(({ taskType }) => ({
      taskType,
      verified: false,
      operationId: null,
      evidenceId: null,
      completedAt: null,
      workerConfigFingerprint: null
    }));
  }

  private getSafeDatabaseErrorCode(error: unknown) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      typeof error.code === 'string' &&
      /^[A-Z][0-9]{4}$/.test(error.code)
    ) {
      return `database_query_${error.code}`;
    }
    return 'database_query_failed';
  }

  private toJsonObject(value: Record<string, unknown>) {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;
  }

  private normalizeUuid(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!UUID_PATTERN.test(normalized)) {
      throw new BadRequestException('续费 Worker 操作格式无效');
    }
    return normalized;
  }

  private getPositiveInteger(
    value: string | undefined,
    fallback: number,
    min: number,
    max: number
  ) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
  }
}
