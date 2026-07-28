import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AppleAccountStatus,
  AppleAccountStatusCheck,
  AppleAccountStatusCheckType,
  Prisma
} from '@prisma/client';
import { Prisma as PrismaNamespace } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { getPagination, type PaginationQuery } from '../common/pagination';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { CreateAppleAccountStatusCheckDto } from './dto/create-apple-account-status-check.dto';

type AppleStatusPageEvidence = {
  pageUrl: string;
  pageTitle: string;
  pageSummary: string;
  checkedAt: string;
};

type StatusCheckWithRelations = AppleAccountStatusCheck & {
  operator?: {
    id: string;
    username: string;
    displayName: string;
  } | null;
  evidenceAttachment?: {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: bigint;
    createdAt: Date;
  } | null;
};

@Injectable()
export class AppleAccountStatusChecksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService
  ) {}

  async list(accountId: string, query: PaginationQuery) {
    await this.assertAccountExists(accountId);
    const pagination = getPagination(query);
    const where: Prisma.AppleAccountStatusCheckWhereInput = { appleAccountId: accountId };
    const include = this.getInclude();
    const [items, total] = await this.prisma.$transaction([
      this.prisma.appleAccountStatusCheck.findMany({
        where,
        include,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' }
      }),
      this.prisma.appleAccountStatusCheck.count({ where })
    ]);

    return {
      items: items.map((item) => this.toResponse(item)),
      total,
      page: pagination.page,
      pageSize: pagination.pageSize
    };
  }

  async create(
    accountId: string,
    dto: CreateAppleAccountStatusCheckDto,
    operator?: AuthenticatedUser
  ) {
    const checkType = this.parseCheckType(dto.checkType ?? 'manual');
    const resultStatus = this.parseResultStatus(dto.resultStatus);
    const balanceSnapshot = this.normalizeNullableDecimal(dto.balanceSnapshot, 'balanceSnapshot');
    const applePageEvidence = this.normalizeApplePageEvidence(dto.applePageEvidence, {
      requireAccountPage: resultStatus === 'normal'
    });
    const remark = this.buildRemarkWithApplePageEvidence(
      this.normalizeNullableString(dto.remark),
      applePageEvidence
    );
    const evidenceAttachmentId = this.normalizeNullableString(dto.evidenceAttachmentId);
    const include = this.getInclude();

    const statusCheck = await this.prisma.$transaction(async (tx) => {
      const account = await tx.appleAccount.findFirst({
        where: { id: accountId, deletedAt: null },
        select: { id: true }
      });

      if (!account) {
        throw new NotFoundException('Apple account not found');
      }

      const createdStatusCheck = await tx.appleAccountStatusCheck.create({
        data: {
          appleAccountId: account.id,
          checkType,
          resultStatus,
          balanceSnapshot,
          remark,
          evidenceAttachmentId,
          operatorId: operator?.id
        },
        include
      });

      await tx.appleAccount.update({
        where: { id: account.id },
        data: {
          status: resultStatus,
          updatedByUserId: operator?.id
        }
      });

      return createdStatusCheck;
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'apple_account',
      action: 'apple_account.status_check.create',
      objectType: 'apple_account_status_check',
      objectId: statusCheck.id,
      afterData: this.toAuditJson({
        appleAccountId: accountId,
        checkType,
        resultStatus,
        balanceSnapshot: balanceSnapshot?.toString() ?? null,
        remark,
        evidenceAttachmentId,
        applePageEvidence
      }),
      remark: `Created Apple ID status check ${statusCheck.id}`
    });

    if (resultStatus !== 'normal') {
      await this.notifyStatusAbnormal(statusCheck, resultStatus);
    }

    return this.toResponse(statusCheck);
  }

  private async notifyStatusAbnormal(
    statusCheck: StatusCheckWithRelations,
    resultStatus: AppleAccountStatus
  ) {
    await this.notificationsService.triggerEvent({
      eventCode: 'apple.account.status_abnormal',
      module: 'apple',
      level: 'error',
      title: 'Apple ID 状态异常',
      content: `Apple ID 状态检测结果为 ${resultStatus}`,
      payload: {
        title: 'Apple ID 状态异常',
        summary: `Apple ID 状态检测结果为 ${resultStatus}`,
        detail: statusCheck.remark ?? '请进入 Apple ID 详情核对账号状态和处理方式。',
        appleAccountId: statusCheck.appleAccountId,
        statusCheckId: statusCheck.id,
        resultStatus,
        checkType: statusCheck.checkType
      }
    });
  }

  private async assertAccountExists(accountId: string) {
    const account = await this.prisma.appleAccount.findFirst({
      where: { id: accountId, deletedAt: null },
      select: { id: true }
    });

    if (!account) {
      throw new NotFoundException('Apple account not found');
    }
  }

  private parseCheckType(value: unknown): AppleAccountStatusCheckType {
    if (value === 'manual' || value === 'automation') {
      return value;
    }

    throw new BadRequestException('checkType is invalid');
  }

  private parseResultStatus(value: unknown): AppleAccountStatus {
    if (
      value === 'normal' ||
      value === 'need_verify' ||
      value === 'locked' ||
      value === 'password_error' ||
      value === 'risk' ||
      value === 'unknown'
    ) {
      return value;
    }

    throw new BadRequestException('resultStatus is invalid');
  }

  private normalizeNullableDecimal(
    value: PrismaNamespace.Decimal.Value | null | undefined,
    field: string
  ) {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const normalized = String(value).trim();
    if (!/^\d+(\.\d{1,8})?$/.test(normalized)) {
      throw new BadRequestException(`${field} must be a non-negative decimal`);
    }

    return new PrismaNamespace.Decimal(normalized).toDecimalPlaces(4);
  }

  private normalizeNullableString(value: string | null | undefined) {
    if (value === null || value === undefined) {
      return null;
    }

    const normalized = value.trim();
    return normalized || null;
  }

  private normalizeApplePageEvidence(
    value: unknown,
    options: { requireAccountPage?: boolean } = {}
  ): AppleStatusPageEvidence {
    const data = this.toRecord(value);
    if (!data) {
      throw new BadRequestException(
        'applePageEvidence from an Apple official page is required for status check'
      );
    }

    const pageUrl = this.normalizeAppleOfficialEvidenceUrl(
      this.getString(data, 'pageUrl') ?? this.getString(data, 'url'),
      { rejectCredentialPage: options.requireAccountPage === true }
    );
    if (!pageUrl) {
      throw new BadRequestException('applePageEvidence.pageUrl must be an Apple official page URL');
    }

    const checkedAt = this.normalizeEvidenceTimestamp(
      this.getString(data, 'checkedAt') ??
        this.getString(data, 'completedAt') ??
        this.getString(data, 'finishedAt')
    );
    if (!checkedAt) {
      throw new BadRequestException('applePageEvidence.checkedAt must be a valid timestamp');
    }

    const pageTitle = this.getString(data, 'pageTitle') ?? '';
    const pageSummary =
      this.getString(data, 'pageSummary') ??
      this.getString(data, 'evidenceSummary') ??
      this.getString(data, 'summary') ??
      pageTitle;
    if (!pageSummary) {
      throw new BadRequestException('applePageEvidence.pageSummary is required');
    }

    return {
      pageUrl,
      pageTitle,
      pageSummary: pageSummary.slice(0, 500),
      checkedAt
    };
  }

  private buildRemarkWithApplePageEvidence(
    remark: string | null,
    evidence: AppleStatusPageEvidence
  ) {
    const evidenceRemark = [
      'Apple官网证据',
      `url=${evidence.pageUrl}`,
      `checkedAt=${evidence.checkedAt}`,
      evidence.pageTitle ? `title=${evidence.pageTitle}` : null,
      `summary=${evidence.pageSummary}`
    ]
      .filter(Boolean)
      .join('；');
    return [remark, evidenceRemark].filter(Boolean).join('\n');
  }

  private normalizeAppleOfficialEvidenceUrl(
    value: string | null,
    options: { rejectCredentialPage?: boolean } = {}
  ) {
    if (!value) return null;
    try {
      const url = new URL(value);
      const hostname = url.hostname.toLowerCase();
      if (
        url.protocol !== 'https:' ||
        (hostname !== 'apple.com' && !hostname.endsWith('.apple.com'))
      ) {
        return null;
      }
      if (options.rejectCredentialPage && this.isAppleCredentialPageUrl(url)) {
        return null;
      }
      return `${url.origin}${url.pathname}`;
    } catch {
      return null;
    }
  }

  private isAppleCredentialPageUrl(url: URL) {
    return /\/(sign-?in|auth|authorize)\b/i.test(url.pathname);
  }

  private normalizeEvidenceTimestamp(value: string | null) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  private toRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  }

  private getString(data: Record<string, unknown>, key: string) {
    const value = data[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private toAuditJson(data: unknown) {
    return JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue;
  }

  private getInclude() {
    return {
      operator: {
        select: {
          id: true,
          username: true,
          displayName: true
        }
      },
      evidenceAttachment: {
        select: {
          id: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true
        }
      }
    } satisfies Prisma.AppleAccountStatusCheckInclude;
  }

  private toResponse(statusCheck: StatusCheckWithRelations) {
    return {
      id: statusCheck.id,
      appleAccountId: statusCheck.appleAccountId,
      checkType: statusCheck.checkType,
      resultStatus: statusCheck.resultStatus,
      balanceSnapshot: statusCheck.balanceSnapshot?.toString() ?? null,
      remark: statusCheck.remark,
      evidenceAttachmentId: statusCheck.evidenceAttachmentId,
      evidenceAttachment: statusCheck.evidenceAttachment
        ? {
            id: statusCheck.evidenceAttachment.id,
            originalName: statusCheck.evidenceAttachment.originalName,
            mimeType: statusCheck.evidenceAttachment.mimeType,
            sizeBytes: statusCheck.evidenceAttachment.sizeBytes.toString(),
            createdAt: statusCheck.evidenceAttachment.createdAt
          }
        : null,
      operator: statusCheck.operator
        ? {
            id: statusCheck.operator.id,
            username: statusCheck.operator.username,
            displayName: statusCheck.operator.displayName
          }
        : null,
      createdAt: statusCheck.createdAt
    };
  }
}
