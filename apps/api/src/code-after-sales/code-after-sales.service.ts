import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type {
  CodeAfterSale,
  CodeAfterSaleStatus,
  CodeDeliveryMethod,
  CodePlatformOrder,
  CodeService,
  Prisma,
  RedeemCode,
  SourcePlatform,
  User
} from '@prisma/client';
import { Prisma as PrismaNamespace } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { getPagination, type PaginationQuery } from '../common/pagination';
import {
  type CodeDeliveryAdapterAuthMode,
  type CodeDeliveryAdapterValue,
  type CodeExternalDeliveryAdapterRuntimeConfig,
  type ExternalDeliveryAttemptSummary,
  EXTERNAL_CODE_DELIVERY_DEFAULT_RETRY_DELAY_MS,
  EXTERNAL_CODE_DELIVERY_DEFAULT_RETRY_MAX_ATTEMPTS,
  EXTERNAL_CODE_DELIVERY_MAX_RETRY_DELAY_MS,
  EXTERNAL_CODE_DELIVERY_MAX_RETRY_MAX_ATTEMPTS,
  EXTERNAL_CODE_DELIVERY_RATE_LIMIT_WINDOW_MS,
  CODE_DELIVERY_RATE_LIMIT_PARAMETER_GROUP,
  getCodeDeliveryAdapterParameterKey,
  getCodeDeliveryRateLimitParameterKey,
  getCodeExternalDeliveryEndpointBlockReason,
  sendCodeExternalDelivery
} from '../common/platform-delivery-adapter';
import { PrismaService } from '../common/prisma/prisma.service';
import type { CompleteCodeAfterSaleDto } from './dto/complete-code-after-sale.dto';
import type { CreateCodeAfterSaleDto } from './dto/create-code-after-sale.dto';
import type { DeliverCodeAfterSaleExternalDto } from './dto/deliver-code-after-sale-external.dto';
import type { ReissueCodeAfterSaleDto } from './dto/reissue-code-after-sale.dto';

interface ListCodeAfterSalesQuery extends PaginationQuery {
  keyword?: string;
  status?: string;
  orderId?: string;
  sortBy?: string;
  sortOrder?: string;
}

type AfterSaleOrder = Pick<
  CodePlatformOrder,
  | 'id'
  | 'platformId'
  | 'externalOrderNo'
  | 'buyerId'
  | 'itemId'
  | 'skuId'
  | 'itemTitle'
  | 'skuName'
  | 'quantity'
  | 'deliveryStatus'
  | 'refundStatus'
  | 'paidAmount'
  | 'platformFee'
  | 'costAmount'
  | 'profitAmount'
> & {
  platform: Pick<SourcePlatform, 'id' | 'name'>;
  service?: Pick<CodeService, 'id' | 'name' | 'faceValue' | 'status'> | null;
};

type AfterSaleCode = Pick<
  RedeemCode,
  'id' | 'serviceId' | 'codeTail' | 'faceValue' | 'cost' | 'status'
>;
type AfterSaleEncryptedCode = AfterSaleCode & Pick<RedeemCode, 'codeEncrypted'>;

type AfterSaleWithRelations = CodeAfterSale & {
  order: AfterSaleOrder;
  originalCode: AfterSaleCode;
  newCode?: AfterSaleCode | null;
  handledBy?: Pick<User, 'id' | 'username' | 'displayName'> | null;
};
type AfterSaleWithEncryptedReissueCode = Omit<AfterSaleWithRelations, 'newCode'> & {
  newCode?: AfterSaleEncryptedCode | null;
};

interface ExternalDeliveryRateLimitReservation {
  blocked: boolean;
  message?: string;
  recentRequestCount: number;
  rateLimitMaxPerMinute: number;
  windowStartedAt: Date;
}

type ReissueCandidate = Pick<
  RedeemCode,
  'id' | 'serviceId' | 'codeEncrypted' | 'codeTail' | 'faceValue' | 'cost' | 'status'
>;

const CODE_AFTER_SALE_SORT_FIELDS: Record<
  string,
  keyof Prisma.CodeAfterSaleOrderByWithRelationInput
> = {
  status: 'status',
  createdAt: 'createdAt',
  completedAt: 'completedAt'
};

@Injectable()
export class CodeAfterSalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
    private readonly fieldEncryptionService: FieldEncryptionService
  ) {}

  async list(query: ListCodeAfterSalesQuery) {
    const pagination = getPagination(query);
    const keyword = query.keyword?.trim();
    const status = this.parseStatus(query.status, false);
    const where: Prisma.CodeAfterSaleWhereInput = {
      status: status ?? undefined,
      orderId: this.normalizeOptionalUuid(query.orderId, 'orderId') ?? undefined,
      OR: keyword
        ? [
            { reason: { contains: keyword, mode: 'insensitive' } },
            { order: { externalOrderNo: { contains: keyword, mode: 'insensitive' } } },
            { originalCode: { codeTail: { contains: keyword, mode: 'insensitive' } } },
            { newCode: { codeTail: { contains: keyword, mode: 'insensitive' } } }
          ]
        : undefined
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.codeAfterSale.findMany({
        where,
        include: this.getAfterSaleInclude(),
        skip: pagination.skip,
        take: pagination.take,
        orderBy: this.buildOrderBy(query)
      }),
      this.prisma.codeAfterSale.count({ where })
    ]);

    return {
      items: items.map((item) => this.toResponse(item)),
      total,
      page: pagination.page,
      pageSize: pagination.pageSize
    };
  }

  async get(id: string) {
    const afterSale = await this.findAfterSaleOrThrow(id);
    return this.toResponse(afterSale);
  }

  async create(dto: CreateCodeAfterSaleDto, operator?: AuthenticatedUser) {
    const orderId = this.normalizeRequiredUuid(dto.orderId, 'orderId');
    const reason = this.normalizeRequiredString(dto.reason, 'reason');
    const requestedCodeId = this.normalizeOptionalUuid(
      dto.originalCodeId ?? undefined,
      'originalCodeId'
    );
    const order = await this.prisma.codePlatformOrder.findUnique({
      where: { id: orderId },
      include: {
        deliveredCodes: {
          where: requestedCodeId
            ? {
                id: requestedCodeId,
                status: 'delivered'
              }
            : {
                status: 'delivered'
              },
          select: {
            id: true,
            serviceId: true,
            codeTail: true,
            faceValue: true,
            cost: true,
            status: true
          },
          orderBy: { deliveredAt: 'asc' }
        }
      }
    });

    if (!order) {
      throw new NotFoundException('Code order not found');
    }

    if (order.deliveryStatus !== 'delivered') {
      throw new BadRequestException('Only delivered orders can create after-sales records');
    }

    const originalCode = order.deliveredCodes[0];

    if (!originalCode) {
      throw new BadRequestException('No delivered redeem code is available for after-sale');
    }

    const afterSale = await this.prisma.$transaction(async (tx) => {
      const updateResult = await tx.redeemCode.updateMany({
        where: {
          id: originalCode.id,
          deliveredOrderId: order.id,
          status: 'delivered'
        },
        data: {
          status: 'after_sale'
        }
      });

      if (updateResult.count !== 1) {
        throw new ConflictException('Redeem code already has after-sale processing');
      }

      return tx.codeAfterSale.create({
        data: {
          orderId: order.id,
          originalCodeId: originalCode.id,
          reason,
          handledByUserId: operator?.id
        },
        include: this.getAfterSaleInclude()
      });
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'code_after_sale',
      action: 'code_after_sale.create',
      objectType: 'code_after_sale',
      objectId: afterSale.id,
      afterData: this.toAuditJson({
        id: afterSale.id,
        orderId: afterSale.orderId,
        externalOrderNo: afterSale.order.externalOrderNo,
        originalCodeTail: afterSale.originalCode.codeTail,
        reason
      }),
      remark: `Created code after-sale record for order ${afterSale.order.externalOrderNo}`
    });

    return this.toResponse(afterSale);
  }

  async reissue(id: string, dto: ReissueCodeAfterSaleDto, operator?: AuthenticatedUser) {
    const afterSale = await this.findAfterSaleOrThrow(id);

    if (afterSale.status !== 'pending') {
      throw new ConflictException('Only pending after-sales can be reissued');
    }

    if (afterSale.newCodeId) {
      throw new ConflictException('After-sale already has a reissued code');
    }

    const newCode = await this.findReissueCode(afterSale, dto.newCodeId ?? undefined);
    const redeemCode = this.fieldEncryptionService.decrypt(newCode.codeEncrypted);

    if (!redeemCode) {
      throw new NotFoundException('Redeem code not found');
    }

    const deliveryMethod = this.normalizeDeliveryMethod(dto.deliveryMethod);
    const deliveryContent =
      this.normalizeNullableString(dto.deliveryContent) ??
      [
        `订单 ${afterSale.order.externalOrderNo} 的售后补发兑换码如下：`,
        redeemCode,
        '请尽快兑换，如有问题请联系客服。'
      ].join('\n');
    const now = new Date();
    const costAmount = afterSale.order.costAmount.plus(newCode.cost);
    const profitAmount = afterSale.order.paidAmount
      .minus(afterSale.order.platformFee)
      .minus(costAmount);

    await this.prisma.$transaction(async (tx) => {
      const updateResult = await tx.redeemCode.updateMany({
        where: {
          id: newCode.id,
          status: 'unsold'
        },
        data: {
          status: 'reissued',
          deliveredOrderId: afterSale.orderId,
          deliveredPlatformId: afterSale.order.platformId,
          deliveredAt: now
        }
      });

      if (updateResult.count !== 1) {
        throw new ConflictException('Reissue redeem code is no longer unsold');
      }

      await tx.codeAfterSale.update({
        where: { id: afterSale.id },
        data: {
          newCodeId: newCode.id,
          handledByUserId: operator?.id
        }
      });

      await tx.codeDeliveryLog.create({
        data: {
          orderId: afterSale.orderId,
          platformId: afterSale.order.platformId,
          externalOrderNo: afterSale.order.externalOrderNo,
          codeId: newCode.id,
          faceValue: newCode.faceValue,
          deliveryMethod,
          deliveryContentSnapshot: deliveryContent,
          deliveryStatus: 'pending',
          cost: newCode.cost,
          paidAmount: new PrismaNamespace.Decimal(0),
          profit: new PrismaNamespace.Decimal(0).minus(newCode.cost)
        }
      });

      await tx.codePlatformOrder.update({
        where: { id: afterSale.orderId },
        data: {
          costAmount,
          profitAmount
        }
      });
    });

    const updated = await this.findAfterSaleOrThrow(id);

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'code_after_sale',
      action: 'code_after_sale.reissue',
      objectType: 'code_after_sale',
      objectId: afterSale.id,
      afterData: this.toAuditJson({
        id: afterSale.id,
        orderId: afterSale.orderId,
        externalOrderNo: afterSale.order.externalOrderNo,
        originalCodeTail: afterSale.originalCode.codeTail,
        newCodeTail: newCode.codeTail,
        deliveryMethod,
        deliveryContentLength: deliveryContent.length,
        costAmount: costAmount.toString(),
        profitAmount: profitAmount.toString(),
        reason: this.normalizeNullableString(dto.reason)
      }),
      remark: `Reissued redeem code for after-sale ${afterSale.id}`
    });

    return {
      afterSale: this.toResponse(updated),
      deliveryContent,
      codeTail: newCode.codeTail
    };
  }

  async complete(id: string, dto: CompleteCodeAfterSaleDto = {}, operator?: AuthenticatedUser) {
    const afterSale = await this.findAfterSaleOrThrow(id);

    if (afterSale.status !== 'pending') {
      throw new ConflictException('Only pending after-sales can be completed');
    }

    if (!afterSale.newCodeId) {
      throw new BadRequestException('After-sale must be reissued before completion');
    }

    if (dto.confirmManualDelivery !== true) {
      throw new BadRequestException(
        'Manual after-sale completion requires confirmManualDelivery=true; use deliver-external for real platform delivery'
      );
    }

    const newCodeId = afterSale.newCodeId;
    const deliveryEvidenceNote = this.normalizeNullableString(dto.deliveryEvidenceNote);
    const completed = await this.prisma.$transaction(async (tx) => {
      const completedAfterSale = await tx.codeAfterSale.update({
        where: { id: afterSale.id },
        data: {
          status: 'completed',
          handledByUserId: operator?.id,
          completedAt: new Date()
        },
        include: this.getAfterSaleInclude()
      });

      await tx.codeDeliveryLog.updateMany({
        where: {
          orderId: afterSale.orderId,
          codeId: newCodeId,
          deliveryStatus: 'pending'
        },
        data: {
          deliveryStatus: 'success',
          errorMessage: null
        }
      });

      return completedAfterSale;
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'code_after_sale',
      action: 'code_after_sale.complete',
      objectType: 'code_after_sale',
      objectId: afterSale.id,
      afterData: this.toAuditJson({
        id: completed.id,
        orderId: completed.orderId,
        status: completed.status,
        newCodeTail: completed.newCode?.codeTail ?? null,
        completionSource: 'manual_operator_confirmation',
        confirmManualDelivery: true,
        externalRequestSent: false,
        deliveryEvidenceNote
      }),
      remark: `Manually confirmed code after-sale record ${afterSale.id}`
    });

    return this.toResponse(completed);
  }

  async deliverExternal(
    id: string,
    dto: DeliverCodeAfterSaleExternalDto = {},
    operator?: AuthenticatedUser
  ) {
    const reason = this.normalizeNullableString(dto.reason) ?? 'after_sale_reissue_external';
    const afterSale = await this.findAfterSaleWithEncryptedReissueCodeOrThrow(id);

    if (afterSale.status !== 'pending') {
      throw new ConflictException('Only pending after-sales can be externally delivered');
    }

    if (!afterSale.newCodeId || !afterSale.newCode) {
      throw new BadRequestException('After-sale must be reissued before external delivery');
    }
    const newCodeId = afterSale.newCode.id;

    const adapter = await this.getExternalDeliveryAdapter(afterSale.order.platformId);
    if (!adapter.endpointUrl) {
      throw new BadRequestException(
        'External delivery endpoint is not configured for this platform'
      );
    }
    const endpointBlockReason = getCodeExternalDeliveryEndpointBlockReason(adapter.endpointUrl);
    if (endpointBlockReason) {
      const now = new Date();
      await this.writeExternalReissuePlatformLog({
        afterSale,
        adapter,
        startedAt: now,
        finishedAt: now,
        status: 'failed',
        message: endpointBlockReason,
        httpStatus: null,
        codeTail: afterSale.newCode.codeTail,
        reason: 'placeholder_code_delivery_endpoint_url',
        requestCount: 0,
        requestBlockedBeforeHttp: true
      });
      await this.auditLogsService.create({
        userId: operator?.id,
        module: 'code_after_sale',
        action: 'code_after_sale.reissue_external_blocked',
        objectType: 'code_after_sale',
        objectId: afterSale.id,
        afterData: this.toAuditJson({
          id: afterSale.id,
          orderId: afterSale.orderId,
          externalOrderNo: afterSale.order.externalOrderNo,
          platformId: afterSale.order.platformId,
          endpointUrl: adapter.endpointUrl,
          newCodeTail: afterSale.newCode.codeTail,
          reason: 'placeholder_code_delivery_endpoint_url',
          message: endpointBlockReason
        }),
        remark: `Blocked placeholder external reissue delivery for after-sale ${afterSale.id}`
      });
      throw new BadRequestException(endpointBlockReason);
    }

    const rateLimitReservation = await this.reserveExternalDeliveryRateLimitSlot(
      afterSale.order.platformId,
      adapter
    );
    if (rateLimitReservation?.blocked) {
      const now = new Date();
      await this.writeExternalReissuePlatformLog({
        afterSale,
        adapter,
        startedAt: now,
        finishedAt: now,
        status: 'failed',
        message: rateLimitReservation.message ?? 'External delivery rate limit exceeded',
        httpStatus: null,
        codeTail: afterSale.newCode.codeTail,
        reason: 'code_delivery_rate_limited',
        requestCount: 0,
        requestBlockedBeforeHttp: true,
        rateLimitMaxPerMinute: rateLimitReservation.rateLimitMaxPerMinute,
        rateLimitRecentRequestCount: rateLimitReservation.recentRequestCount
      });
      await this.auditLogsService.create({
        userId: operator?.id,
        module: 'code_after_sale',
        action: 'code_after_sale.reissue_external_rate_limited',
        objectType: 'code_after_sale',
        objectId: afterSale.id,
        afterData: this.toAuditJson({
          id: afterSale.id,
          orderId: afterSale.orderId,
          externalOrderNo: afterSale.order.externalOrderNo,
          platformId: afterSale.order.platformId,
          endpointUrl: adapter.endpointUrl,
          newCodeTail: afterSale.newCode.codeTail,
          reason: 'code_delivery_rate_limited',
          recentRequestCount: rateLimitReservation.recentRequestCount,
          rateLimitMaxPerMinute: rateLimitReservation.rateLimitMaxPerMinute,
          windowStartedAt: rateLimitReservation.windowStartedAt.toISOString(),
          message: rateLimitReservation.message
        }),
        remark: `Blocked rate-limited external reissue delivery for after-sale ${afterSale.id}`
      });
      throw new BadRequestException(
        rateLimitReservation.message ?? 'External delivery rate limit exceeded'
      );
    }

    const redeemCode = this.fieldEncryptionService.decrypt(afterSale.newCode.codeEncrypted);
    if (!redeemCode) {
      throw new NotFoundException('Redeem code not found');
    }

    const deliveryContent = [
      `订单 ${afterSale.order.externalOrderNo} 的售后补发兑换码如下：`,
      redeemCode,
      '请尽快兑换，如有问题请联系客服。'
    ].join('\n');
    const startedAt = new Date();
    const result = await sendCodeExternalDelivery(
      {
        orderId: afterSale.order.id,
        externalOrderNo: afterSale.order.externalOrderNo,
        buyerId: afterSale.order.buyerId,
        itemId: afterSale.order.itemId,
        skuId: afterSale.order.skuId,
        itemTitle: afterSale.order.itemTitle,
        skuName: afterSale.order.skuName,
        quantity: 1,
        deliveryContent,
        codes: [
          {
            codeTail: afterSale.newCode.codeTail,
            redeemCode
          }
        ]
      },
      adapter
    );
    const finishedAt = new Date();

    if (!result.success) {
      await this.prisma.codeDeliveryLog.updateMany({
        where: {
          orderId: afterSale.orderId,
          codeId: newCodeId,
          deliveryStatus: { in: ['pending', 'failed'] }
        },
        data: {
          deliveryStatus: 'failed',
          errorMessage: result.message
        }
      });
      await this.writeExternalReissuePlatformLog({
        afterSale,
        adapter,
        startedAt,
        finishedAt,
        status: 'failed',
        message: result.message,
        httpStatus: result.httpStatus,
        codeTail: afterSale.newCode.codeTail,
        reason,
        requestCount: result.requestCount,
        attempts: result.attempts,
        retryMaxAttempts: adapter.retryMaxAttempts,
        retryDelayMs: adapter.retryDelayMs,
        rateLimitMaxPerMinute: rateLimitReservation?.rateLimitMaxPerMinute,
        rateLimitRecentRequestCount: rateLimitReservation?.recentRequestCount
      });
      await this.auditLogsService.create({
        userId: operator?.id,
        module: 'code_after_sale',
        action: 'code_after_sale.reissue_external_failed',
        objectType: 'code_after_sale',
        objectId: afterSale.id,
        afterData: this.toAuditJson({
          id: afterSale.id,
          orderId: afterSale.orderId,
          externalOrderNo: afterSale.order.externalOrderNo,
          platformId: afterSale.order.platformId,
          endpointUrl: adapter.endpointUrl,
          httpStatus: result.httpStatus,
          newCodeTail: afterSale.newCode.codeTail,
          reason,
          requestCount: result.requestCount,
          errorMessage: result.message
        }),
        remark: `External after-sale reissue delivery failed for ${afterSale.id}`
      });
      throw new BadRequestException(result.message);
    }

    const completed = await this.prisma.$transaction(async (tx) => {
      const completedAfterSale = await tx.codeAfterSale.update({
        where: { id: afterSale.id },
        data: {
          status: 'completed',
          handledByUserId: operator?.id,
          completedAt: new Date()
        },
        include: this.getAfterSaleInclude()
      });

      await tx.codeDeliveryLog.updateMany({
        where: {
          orderId: afterSale.orderId,
          codeId: newCodeId,
          deliveryStatus: { in: ['pending', 'failed'] }
        },
        data: {
          deliveryStatus: 'success',
          errorMessage: null
        }
      });

      return completedAfterSale;
    });

    await this.writeExternalReissuePlatformLog({
      afterSale,
      adapter,
      startedAt,
      finishedAt,
      status: 'success',
      message: result.message,
      httpStatus: result.httpStatus,
      codeTail: afterSale.newCode.codeTail,
      reason,
      requestCount: result.requestCount,
      attempts: result.attempts,
      retryMaxAttempts: adapter.retryMaxAttempts,
      retryDelayMs: adapter.retryDelayMs,
      rateLimitMaxPerMinute: rateLimitReservation?.rateLimitMaxPerMinute,
      rateLimitRecentRequestCount: rateLimitReservation?.recentRequestCount
    });
    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'code_after_sale',
      action: 'code_after_sale.reissue_external',
      objectType: 'code_after_sale',
      objectId: afterSale.id,
      afterData: this.toAuditJson({
        id: afterSale.id,
        orderId: afterSale.orderId,
        externalOrderNo: afterSale.order.externalOrderNo,
        platformId: afterSale.order.platformId,
        endpointUrl: adapter.endpointUrl,
        httpStatus: result.httpStatus,
        newCodeTail: afterSale.newCode.codeTail,
        reason,
        requestCount: result.requestCount
      }),
      remark: `External after-sale reissue delivery succeeded for ${afterSale.id}`
    });

    return this.toResponse(completed);
  }

  private async findAfterSaleOrThrow(id: string) {
    const afterSaleId = this.normalizeRequiredUuid(id, 'id');
    const afterSale = await this.prisma.codeAfterSale.findUnique({
      where: { id: afterSaleId },
      include: this.getAfterSaleInclude()
    });

    if (!afterSale) {
      throw new NotFoundException('Code after-sale record not found');
    }

    return afterSale;
  }

  private async findAfterSaleWithEncryptedReissueCodeOrThrow(
    id: string
  ): Promise<AfterSaleWithEncryptedReissueCode> {
    const afterSaleId = this.normalizeRequiredUuid(id, 'id');
    const afterSale = await this.prisma.codeAfterSale.findUnique({
      where: { id: afterSaleId },
      include: {
        ...this.getAfterSaleInclude(),
        newCode: {
          select: {
            id: true,
            serviceId: true,
            codeEncrypted: true,
            codeTail: true,
            faceValue: true,
            cost: true,
            status: true
          }
        }
      }
    });

    if (!afterSale) {
      throw new NotFoundException('Code after-sale record not found');
    }

    return afterSale;
  }

  private async getExternalDeliveryAdapter(
    platformId: string
  ): Promise<CodeExternalDeliveryAdapterRuntimeConfig> {
    const parameter = await this.prisma.systemParameter.findUnique({
      where: { key: getCodeDeliveryAdapterParameterKey(platformId) }
    });
    const value = this.normalizeDeliveryAdapterValue(parameter?.value);
    const accessToken = this.fieldEncryptionService.decrypt(value.accessTokenEncrypted);

    if (value.endpointUrl && value.authMode !== 'none' && !accessToken) {
      throw new BadRequestException('External delivery access token is not configured');
    }

    return {
      endpointUrl: value.endpointUrl ?? null,
      authMode: value.authMode ?? 'bearer',
      accessToken,
      retryMaxAttempts: value.retryMaxAttempts ?? EXTERNAL_CODE_DELIVERY_DEFAULT_RETRY_MAX_ATTEMPTS,
      retryDelayMs: value.retryDelayMs ?? EXTERNAL_CODE_DELIVERY_DEFAULT_RETRY_DELAY_MS,
      rateLimitMaxPerMinute: value.rateLimitMaxPerMinute ?? 0
    };
  }

  private normalizeDeliveryAdapterValue(value: unknown): CodeDeliveryAdapterValue {
    const data = this.toObject(value) ?? {};
    return {
      endpointUrl: this.getNullableString(data.endpointUrl),
      authMode: this.parseDeliveryAdapterAuthMode(data.authMode),
      accessTokenEncrypted: this.getNullableString(data.accessTokenEncrypted),
      accessTokenTail: this.getNullableString(data.accessTokenTail),
      retryMaxAttempts: this.parseExternalDeliveryAdapterInteger(
        data.retryMaxAttempts,
        'retryMaxAttempts',
        1,
        EXTERNAL_CODE_DELIVERY_MAX_RETRY_MAX_ATTEMPTS
      ),
      retryDelayMs: this.parseExternalDeliveryAdapterInteger(
        data.retryDelayMs,
        'retryDelayMs',
        0,
        EXTERNAL_CODE_DELIVERY_MAX_RETRY_DELAY_MS
      ),
      rateLimitMaxPerMinute: this.parseExternalDeliveryAdapterInteger(
        data.rateLimitMaxPerMinute,
        'rateLimitMaxPerMinute',
        0,
        600,
        0
      ),
      updatedAt: this.getNullableString(data.updatedAt)
    };
  }

  private parseDeliveryAdapterAuthMode(value: unknown): CodeDeliveryAdapterAuthMode {
    if (value === undefined || value === null || value === '') {
      return 'bearer';
    }

    if (value === 'none' || value === 'bearer' || value === 'x_api_key') {
      return value;
    }

    throw new BadRequestException('delivery adapter authMode is invalid');
  }

  private parseExternalDeliveryAdapterInteger(
    value: unknown,
    field: string,
    min: number,
    max: number,
    fallback?: number
  ) {
    if (value === undefined || value === null || value === '') {
      if (fallback !== undefined) return fallback;
      return field === 'retryDelayMs'
        ? EXTERNAL_CODE_DELIVERY_DEFAULT_RETRY_DELAY_MS
        : EXTERNAL_CODE_DELIVERY_DEFAULT_RETRY_MAX_ATTEMPTS;
    }

    const normalized = typeof value === 'string' ? Number(value.trim()) : value;
    if (
      typeof normalized !== 'number' ||
      !Number.isInteger(normalized) ||
      normalized < min ||
      normalized > max
    ) {
      throw new BadRequestException(`${field} must be an integer between ${min} and ${max}`);
    }

    return normalized;
  }

  private async findReissueCode(afterSale: AfterSaleWithRelations, newCodeId?: string | null) {
    const where: Prisma.RedeemCodeWhereInput = {
      id: newCodeId ? this.normalizeRequiredUuid(newCodeId, 'newCodeId') : undefined,
      serviceId: afterSale.originalCode.serviceId,
      faceValue: afterSale.originalCode.faceValue,
      status: 'unsold'
    };

    const code = await this.prisma.redeemCode.findFirst({
      where,
      select: {
        id: true,
        serviceId: true,
        codeEncrypted: true,
        codeTail: true,
        faceValue: true,
        cost: true,
        status: true
      },
      orderBy: { createdAt: 'asc' }
    });

    if (!code) {
      throw new BadRequestException('No unsold redeem code is available for reissue');
    }

    return code satisfies ReissueCandidate;
  }

  private getAfterSaleInclude() {
    return {
      order: {
        select: {
          id: true,
          platformId: true,
          externalOrderNo: true,
          buyerId: true,
          itemId: true,
          skuId: true,
          itemTitle: true,
          skuName: true,
          quantity: true,
          deliveryStatus: true,
          refundStatus: true,
          paidAmount: true,
          platformFee: true,
          costAmount: true,
          profitAmount: true,
          platform: {
            select: {
              id: true,
              name: true
            }
          },
          service: {
            select: {
              id: true,
              name: true,
              faceValue: true,
              status: true
            }
          }
        }
      },
      originalCode: {
        select: {
          id: true,
          serviceId: true,
          codeTail: true,
          faceValue: true,
          cost: true,
          status: true
        }
      },
      newCode: {
        select: {
          id: true,
          serviceId: true,
          codeTail: true,
          faceValue: true,
          cost: true,
          status: true
        }
      },
      handledBy: {
        select: {
          id: true,
          username: true,
          displayName: true
        }
      }
    } satisfies Prisma.CodeAfterSaleInclude;
  }

  private parseStatus(value: unknown, strict: boolean) {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }

    if (value === 'pending' || value === 'completed' || value === 'rejected') {
      return value satisfies CodeAfterSaleStatus;
    }

    if (strict) {
      throw new BadRequestException('Invalid code after-sale status');
    }

    return undefined;
  }

  private buildOrderBy(
    query: ListCodeAfterSalesQuery
  ): Prisma.CodeAfterSaleOrderByWithRelationInput[] {
    const sortField = query.sortBy ? CODE_AFTER_SALE_SORT_FIELDS[query.sortBy] : undefined;
    const sortOrder = this.parseSortOrder(query.sortOrder);

    if (!sortField || !sortOrder) {
      return [{ createdAt: 'desc' }];
    }

    return sortField === 'createdAt'
      ? [{ createdAt: sortOrder }]
      : [{ [sortField]: sortOrder }, { createdAt: 'desc' }];
  }

  private parseSortOrder(value: unknown) {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }

    if (value === 'asc' || value === 'desc') {
      return value;
    }

    throw new BadRequestException('sortOrder is invalid');
  }

  private normalizeDeliveryMethod(value: unknown): CodeDeliveryMethod {
    if (value === undefined || value === null || value === '') {
      return 'manual';
    }

    if (
      value === 'eticket' ||
      value === 'dummy_send' ||
      value === 'message_card' ||
      value === 'manual'
    ) {
      return value;
    }

    throw new BadRequestException('Invalid code delivery method');
  }

  private normalizeRequiredUuid(value: unknown, field: string) {
    const normalized = this.normalizeRequiredString(value, field);

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(normalized)) {
      throw new BadRequestException(`${field} must be a uuid`);
    }

    return normalized;
  }

  private normalizeOptionalUuid(value: string | null | undefined, field: string) {
    if (!value) {
      return undefined;
    }

    return this.normalizeRequiredUuid(value, field);
  }

  private normalizeRequiredString(value: unknown, field: string) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`${field} is required`);
    }

    return value.trim();
  }

  private normalizeNullableString(value: string | null | undefined) {
    if (value === null || value === undefined) {
      return null;
    }

    const normalized = value.trim();
    return normalized || null;
  }

  private async writeExternalReissuePlatformLog(input: {
    afterSale: AfterSaleWithEncryptedReissueCode;
    adapter: { endpointUrl: string | null; authMode: CodeDeliveryAdapterAuthMode };
    startedAt: Date;
    finishedAt: Date;
    status: 'success' | 'failed';
    message: string;
    httpStatus: number | null;
    codeTail: string;
    reason: string;
    requestCount?: number;
    requestBlockedBeforeHttp?: boolean;
    attempts?: ExternalDeliveryAttemptSummary[];
    retryMaxAttempts?: number;
    retryDelayMs?: number;
    rateLimitMaxPerMinute?: number;
    rateLimitRecentRequestCount?: number;
  }) {
    await this.prisma.platformSyncLog.create({
      data: {
        platform: input.afterSale.order.platformId,
        syncType: 'code_after_sale_reissue_external',
        status: input.status,
        requestCount: input.requestCount ?? 1,
        errorRate: new PrismaNamespace.Decimal(input.status === 'success' ? 0 : 1),
        errorMessage: input.status === 'success' ? null : this.truncateMessage(input.message),
        startedAt: input.startedAt,
        finishedAt: input.finishedAt,
        metadata: this.toAuditJson({
          action: 'code_after_sale_reissue_external',
          afterSaleId: input.afterSale.id,
          orderId: input.afterSale.orderId,
          externalOrderNo: input.afterSale.order.externalOrderNo,
          endpointConfigured: Boolean(input.adapter.endpointUrl),
          authMode: input.adapter.authMode,
          httpStatus: input.httpStatus,
          codeTail: input.codeTail,
          reason: input.reason,
          retryMaxAttempts: input.retryMaxAttempts ?? null,
          retryDelayMs: input.retryDelayMs ?? null,
          rateLimitMaxPerMinute: input.rateLimitMaxPerMinute ?? null,
          rateLimitRecentRequestCount: input.rateLimitRecentRequestCount ?? null,
          requestAttempts: input.attempts ?? [],
          requestBlockedBeforeHttp: Boolean(input.requestBlockedBeforeHttp),
          externalRequestSent: Boolean(
            !input.requestBlockedBeforeHttp && (input.requestCount ?? 1) > 0
          )
        })
      }
    });
  }

  private async reserveExternalDeliveryRateLimitSlot(
    platformId: string,
    adapter: CodeExternalDeliveryAdapterRuntimeConfig
  ): Promise<ExternalDeliveryRateLimitReservation | null> {
    if (adapter.rateLimitMaxPerMinute <= 0) {
      return null;
    }

    const key = getCodeDeliveryRateLimitParameterKey(platformId);
    const lockKey = `code_delivery_rate_limit:${platformId}`;
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw(
        PrismaNamespace.sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`
      );

      const parameter = await tx.systemParameter.findUnique({ where: { key } });
      const state = this.normalizeRateLimitState(parameter?.value);
      const existingWindowStartedAt = state.windowStartedAt;
      const windowStartedAt =
        existingWindowStartedAt &&
        now.getTime() - existingWindowStartedAt.getTime() <
          EXTERNAL_CODE_DELIVERY_RATE_LIMIT_WINDOW_MS
          ? existingWindowStartedAt
          : now;
      const currentCount = windowStartedAt === existingWindowStartedAt ? state.reservedCount : 0;

      if (currentCount >= adapter.rateLimitMaxPerMinute) {
        return {
          blocked: true,
          message: `外部发货接口已达到平台限流：最近 60 秒已有 ${currentCount} 次预占或真实请求，当前限制为 ${adapter.rateLimitMaxPerMinute} 次/分钟，请稍后重试`,
          recentRequestCount: currentCount,
          rateLimitMaxPerMinute: adapter.rateLimitMaxPerMinute,
          windowStartedAt
        };
      }

      const nextCount = currentCount + 1;
      await tx.systemParameter.upsert({
        where: { key },
        update: {
          value: this.toAuditJson({
            platformId,
            windowStartedAt: windowStartedAt.toISOString(),
            reservedCount: nextCount,
            rateLimitMaxPerMinute: adapter.rateLimitMaxPerMinute,
            updatedAt: now.toISOString()
          }),
          group: CODE_DELIVERY_RATE_LIMIT_PARAMETER_GROUP,
          remark: '兑换码外部发货限流预占用状态'
        },
        create: {
          key,
          value: this.toAuditJson({
            platformId,
            windowStartedAt: windowStartedAt.toISOString(),
            reservedCount: nextCount,
            rateLimitMaxPerMinute: adapter.rateLimitMaxPerMinute,
            updatedAt: now.toISOString()
          }),
          group: CODE_DELIVERY_RATE_LIMIT_PARAMETER_GROUP,
          remark: '兑换码外部发货限流预占用状态'
        }
      });

      return {
        blocked: false,
        recentRequestCount: nextCount,
        rateLimitMaxPerMinute: adapter.rateLimitMaxPerMinute,
        windowStartedAt
      };
    });
  }

  private normalizeRateLimitState(value: unknown) {
    const data = this.toObject(value) ?? {};
    const windowStartedAtValue = this.getNullableString(data.windowStartedAt);
    const windowStartedAt = windowStartedAtValue ? new Date(windowStartedAtValue) : null;
    const reservedCountValue = data.reservedCount;
    const reservedCount =
      typeof reservedCountValue === 'number' && Number.isInteger(reservedCountValue)
        ? reservedCountValue
        : typeof reservedCountValue === 'string' && reservedCountValue.trim()
          ? Number(reservedCountValue.trim())
          : 0;

    return {
      windowStartedAt:
        windowStartedAt && Number.isFinite(windowStartedAt.getTime()) ? windowStartedAt : null,
      reservedCount: Number.isInteger(reservedCount) && reservedCount > 0 ? reservedCount : 0
    };
  }

  private toObject(value: unknown) {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  }

  private getNullableString(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private truncateMessage(value: string) {
    const normalized = value.replace(/\s+/g, ' ').trim();
    return normalized.length > 500 ? `${normalized.slice(0, 497)}...` : normalized;
  }

  private toAuditJson(data: unknown) {
    return JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue;
  }

  private toResponse(afterSale: AfterSaleWithRelations) {
    return {
      id: afterSale.id,
      orderId: afterSale.orderId,
      order: {
        id: afterSale.order.id,
        externalOrderNo: afterSale.order.externalOrderNo,
        itemTitle: afterSale.order.itemTitle,
        skuName: afterSale.order.skuName,
        deliveryStatus: afterSale.order.deliveryStatus,
        refundStatus: afterSale.order.refundStatus,
        paidAmount: afterSale.order.paidAmount.toString(),
        platformFee: afterSale.order.platformFee.toString(),
        costAmount: afterSale.order.costAmount.toString(),
        profitAmount: afterSale.order.profitAmount.toString(),
        platform: afterSale.order.platform,
        service: afterSale.order.service
          ? {
              id: afterSale.order.service.id,
              name: afterSale.order.service.name,
              faceValue: afterSale.order.service.faceValue.toString(),
              status: afterSale.order.service.status
            }
          : null
      },
      originalCodeId: afterSale.originalCodeId,
      originalCode: {
        id: afterSale.originalCode.id,
        codeTail: afterSale.originalCode.codeTail,
        faceValue: afterSale.originalCode.faceValue.toString(),
        cost: afterSale.originalCode.cost.toString(),
        status: afterSale.originalCode.status
      },
      newCodeId: afterSale.newCodeId,
      newCode: afterSale.newCode
        ? {
            id: afterSale.newCode.id,
            codeTail: afterSale.newCode.codeTail,
            faceValue: afterSale.newCode.faceValue.toString(),
            cost: afterSale.newCode.cost.toString(),
            status: afterSale.newCode.status
          }
        : null,
      reason: afterSale.reason,
      status: afterSale.status,
      handledBy: afterSale.handledBy
        ? {
            id: afterSale.handledBy.id,
            username: afterSale.handledBy.username,
            displayName: afterSale.handledBy.displayName
          }
        : null,
      createdAt: afterSale.createdAt,
      completedAt: afterSale.completedAt
    };
  }
}
