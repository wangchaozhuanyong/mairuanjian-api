import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, SourcePlatform, SourcePlatformStatus } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { getListCacheKey } from '../common/cache/list-cache-key';
import { TimedMemoryCache } from '../common/cache/timed-memory-cache';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { getPagination, type PaginationQuery } from '../common/pagination';
import {
  CODE_DELIVERY_ADAPTER_PARAMETER_GROUP,
  type CodeDeliveryAdapterAuthMode,
  type CodeDeliveryAdapterValue,
  getCodeDeliveryAdapterParameterKey
} from '../common/platform-delivery-adapter';
import { PrismaService } from '../common/prisma/prisma.service';
import type { CreateSourcePlatformDto } from './dto/create-source-platform.dto';
import type { SaveDeliveryAdapterDto } from './dto/save-delivery-adapter.dto';
import type { UpdateSourcePlatformDto } from './dto/update-source-platform.dto';

interface ListSourcePlatformsQuery extends PaginationQuery {
  keyword?: string;
  status?: string;
  sortBy?: string;
  sortOrder?: string;
}

const SOURCE_PLATFORM_SORT_FIELDS: Record<
  string,
  keyof Prisma.SourcePlatformOrderByWithRelationInput
> = {
  name: 'name',
  feeRate: 'feeRate',
  feeFixed: 'feeFixed',
  status: 'status',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};
const SOURCE_PLATFORM_LIST_CACHE_TTL_MS = 120_000;
const DELIVERY_ADAPTER_DEFAULT_RETRY_MAX_ATTEMPTS = 1;
const DELIVERY_ADAPTER_MAX_RETRY_MAX_ATTEMPTS = 5;
const DELIVERY_ADAPTER_DEFAULT_RETRY_DELAY_MS = 1_000;
const DELIVERY_ADAPTER_MAX_RETRY_DELAY_MS = 30_000;
const DELIVERY_ADAPTER_DEFAULT_RATE_LIMIT_MAX_PER_MINUTE = 0;
const DELIVERY_ADAPTER_MAX_RATE_LIMIT_MAX_PER_MINUTE = 600;

@Injectable()
export class SourcePlatformsService {
  private readonly listCache = new TimedMemoryCache();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
    private readonly fieldEncryptionService: FieldEncryptionService
  ) {}

  async list(query: ListSourcePlatformsQuery) {
    return this.listCache.getOrSet(
      getListCacheKey('source-platforms', query),
      SOURCE_PLATFORM_LIST_CACHE_TTL_MS,
      () => this.listUncached(query)
    );
  }

  private async listUncached(query: ListSourcePlatformsQuery) {
    const pagination = getPagination(query);
    const status = this.parseStatus(query.status, false);
    const keyword = query.keyword?.trim();
    const where: Prisma.SourcePlatformWhereInput = {
      deletedAt: null,
      status: status ?? undefined,
      OR: keyword
        ? [
            { name: { contains: keyword, mode: 'insensitive' } },
            { remark: { contains: keyword, mode: 'insensitive' } }
          ]
        : undefined
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.sourcePlatform.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: this.buildOrderBy(query)
      }),
      this.prisma.sourcePlatform.count({ where })
    ]);

    return {
      items: items.map((item) => this.toResponse(item)),
      total,
      page: pagination.page,
      pageSize: pagination.pageSize
    };
  }

  async get(id: string) {
    const sourcePlatform = await this.prisma.sourcePlatform.findFirst({
      where: {
        id,
        deletedAt: null
      }
    });

    if (!sourcePlatform) {
      throw new NotFoundException('Source platform not found');
    }

    return this.toResponse(sourcePlatform);
  }

  async create(dto: CreateSourcePlatformDto, operator?: AuthenticatedUser) {
    this.assertRequiredString(dto.name, 'name');

    const sourcePlatform = await this.prisma.sourcePlatform.create({
      data: {
        name: dto.name.trim(),
        feeRate: this.normalizeDecimal(dto.feeRate, 'feeRate'),
        feeFixed: this.normalizeDecimal(dto.feeFixed, 'feeFixed'),
        status: this.parseStatus(dto.status, true) ?? 'active',
        remark: this.normalizeNullableString(dto.remark),
        ...(operator?.id
          ? {
              createdBy: { connect: { id: operator.id } },
              updatedBy: { connect: { id: operator.id } }
            }
          : {})
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'source_platform',
      action: 'source_platform.create',
      objectType: 'source_platform',
      objectId: sourcePlatform.id,
      afterData: this.toResponse(sourcePlatform),
      remark: `Created source platform ${sourcePlatform.name}`
    });

    this.listCache.clear();

    return this.get(sourcePlatform.id);
  }

  async update(id: string, dto: UpdateSourcePlatformDto, operator?: AuthenticatedUser) {
    const existingSourcePlatform = await this.prisma.sourcePlatform.findFirst({
      where: {
        id,
        deletedAt: null
      }
    });

    if (!existingSourcePlatform) {
      throw new NotFoundException('Source platform not found');
    }

    const data: Prisma.SourcePlatformUpdateInput = {
      updatedBy: operator?.id
        ? {
            connect: {
              id: operator.id
            }
          }
        : undefined
    };

    if (dto.name !== undefined) {
      this.assertRequiredString(dto.name, 'name');
      data.name = dto.name.trim();
    }

    if (dto.feeRate !== undefined) {
      data.feeRate = this.normalizeDecimal(dto.feeRate, 'feeRate');
    }

    if (dto.feeFixed !== undefined) {
      data.feeFixed = this.normalizeDecimal(dto.feeFixed, 'feeFixed');
    }

    if (dto.status !== undefined) {
      data.status = this.parseStatus(dto.status, true);
    }

    if (dto.remark !== undefined) {
      data.remark = this.normalizeNullableString(dto.remark);
    }

    await this.prisma.sourcePlatform.update({
      where: {
        id
      },
      data
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'source_platform',
      action: 'source_platform.update',
      objectType: 'source_platform',
      objectId: id,
      beforeData: this.toResponse(existingSourcePlatform),
      afterData: this.toAuditJson(dto),
      remark: `Updated source platform ${existingSourcePlatform.name}`
    });

    this.listCache.clear();

    return this.get(id);
  }

  async remove(id: string, operator?: AuthenticatedUser) {
    const existingSourcePlatform = await this.prisma.sourcePlatform.findFirst({
      where: {
        id,
        deletedAt: null
      }
    });

    if (!existingSourcePlatform) {
      throw new NotFoundException('Source platform not found');
    }

    await this.prisma.sourcePlatform.update({
      where: {
        id
      },
      data: {
        deletedAt: new Date(),
        updatedByUserId: operator?.id
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'source_platform',
      action: 'source_platform.delete',
      objectType: 'source_platform',
      objectId: id,
      beforeData: this.toResponse(existingSourcePlatform),
      remark: `Deleted source platform ${existingSourcePlatform.name}`
    });

    this.listCache.clear();

    return {
      deleted: true
    };
  }

  async getDeliveryAdapter(id: string) {
    const sourcePlatform = await this.findSourcePlatformOrThrow(id);
    const parameter = await this.prisma.systemParameter.findUnique({
      where: { key: getCodeDeliveryAdapterParameterKey(sourcePlatform.id) }
    });
    const value = this.normalizeDeliveryAdapterValue(parameter?.value);

    return this.toDeliveryAdapterResponse(sourcePlatform, value, parameter?.updatedAt ?? null);
  }

  async saveDeliveryAdapter(id: string, dto: SaveDeliveryAdapterDto, operator?: AuthenticatedUser) {
    const sourcePlatform = await this.findSourcePlatformOrThrow(id);
    const key = getCodeDeliveryAdapterParameterKey(sourcePlatform.id);
    const existing = await this.prisma.systemParameter.findUnique({
      where: { key }
    });
    const existingValue = this.normalizeDeliveryAdapterValue(existing?.value);
    const clearAccessToken = Boolean(dto.clearAccessToken);
    const accessToken =
      dto.accessToken === undefined ? undefined : this.normalizeNullableString(dto.accessToken);
    const endpointUrl =
      dto.endpointUrl === undefined
        ? (existingValue.endpointUrl ?? null)
        : this.normalizeNullableUrl(dto.endpointUrl, 'endpointUrl');
    const authMode = this.parseDeliveryAdapterAuthMode(dto.authMode ?? existingValue.authMode);
    const retryMaxAttempts =
      dto.retryMaxAttempts === undefined
        ? (existingValue.retryMaxAttempts ?? DELIVERY_ADAPTER_DEFAULT_RETRY_MAX_ATTEMPTS)
        : this.parseDeliveryAdapterInteger(
            dto.retryMaxAttempts,
            'retryMaxAttempts',
            1,
            DELIVERY_ADAPTER_MAX_RETRY_MAX_ATTEMPTS
          );
    const retryDelayMs =
      dto.retryDelayMs === undefined
        ? (existingValue.retryDelayMs ?? DELIVERY_ADAPTER_DEFAULT_RETRY_DELAY_MS)
        : this.parseDeliveryAdapterInteger(
            dto.retryDelayMs,
            'retryDelayMs',
            0,
            DELIVERY_ADAPTER_MAX_RETRY_DELAY_MS
          );
    const rateLimitMaxPerMinute =
      dto.rateLimitMaxPerMinute === undefined
        ? (existingValue.rateLimitMaxPerMinute ??
          DELIVERY_ADAPTER_DEFAULT_RATE_LIMIT_MAX_PER_MINUTE)
        : this.parseDeliveryAdapterInteger(
            dto.rateLimitMaxPerMinute,
            'rateLimitMaxPerMinute',
            0,
            DELIVERY_ADAPTER_MAX_RATE_LIMIT_MAX_PER_MINUTE,
            DELIVERY_ADAPTER_DEFAULT_RATE_LIMIT_MAX_PER_MINUTE
          );
    const accessTokenEncrypted = this.resolveEncryptedField(
      existingValue.accessTokenEncrypted,
      accessToken,
      clearAccessToken
    );
    const accessTokenTail = this.resolveSecretTail(
      existingValue.accessTokenTail,
      accessToken,
      clearAccessToken
    );

    if (endpointUrl && authMode !== 'none' && !accessTokenEncrypted) {
      throw new BadRequestException('accessToken is required for this delivery adapter auth mode');
    }

    const value: CodeDeliveryAdapterValue = {
      endpointUrl,
      authMode,
      accessTokenEncrypted,
      accessTokenTail,
      retryMaxAttempts,
      retryDelayMs,
      rateLimitMaxPerMinute,
      updatedAt: new Date().toISOString()
    };
    const parameter = await this.prisma.systemParameter.upsert({
      where: { key },
      update: {
        value: this.toAuditJson(value),
        group: CODE_DELIVERY_ADAPTER_PARAMETER_GROUP,
        remark: `${sourcePlatform.name} 兑换码外部发货 Adapter`,
        updatedByUserId: operator?.id
      },
      create: {
        key,
        value: this.toAuditJson(value),
        group: CODE_DELIVERY_ADAPTER_PARAMETER_GROUP,
        remark: `${sourcePlatform.name} 兑换码外部发货 Adapter`,
        updatedByUserId: operator?.id
      }
    });
    const response = this.toDeliveryAdapterResponse(sourcePlatform, value, parameter.updatedAt);

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'source_platform',
      action: 'source_platform.delivery_adapter.save',
      objectType: 'system_parameter',
      objectId: parameter.id,
      beforeData: existing
        ? this.toAuditJson(
            this.toDeliveryAdapterResponse(sourcePlatform, existingValue, existing.updatedAt)
          )
        : undefined,
      afterData: this.toAuditJson(response),
      remark: `Saved code delivery adapter for source platform ${sourcePlatform.name}`
    });

    return response;
  }

  private parseStatus(value: unknown, strict: boolean) {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }

    if (value === 'active' || value === 'disabled') {
      return value satisfies SourcePlatformStatus;
    }

    if (strict) {
      throw new BadRequestException('Invalid source platform status');
    }

    return undefined;
  }

  private parseDeliveryAdapterAuthMode(value: unknown): CodeDeliveryAdapterAuthMode {
    if (value === undefined || value === null || value === '') {
      return 'bearer';
    }

    if (value === 'none' || value === 'bearer' || value === 'x_api_key') {
      return value;
    }

    throw new BadRequestException('authMode is invalid');
  }

  private parseDeliveryAdapterInteger(
    value: unknown,
    field: string,
    min: number,
    max: number,
    fallback?: number
  ) {
    if (value === undefined || value === null || value === '') {
      if (fallback !== undefined) return fallback;
      return field === 'retryDelayMs'
        ? DELIVERY_ADAPTER_DEFAULT_RETRY_DELAY_MS
        : DELIVERY_ADAPTER_DEFAULT_RETRY_MAX_ATTEMPTS;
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

  private assertRequiredString(value: unknown, field: string): asserts value is string {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`${field} is required`);
    }
  }

  private normalizeDecimal(value: string | number | undefined, field: string) {
    if (value === undefined || value === '') {
      return '0';
    }

    const normalized = String(value).trim();
    if (!/^\d+(\.\d{1,4})?$/.test(normalized)) {
      throw new BadRequestException(`${field} must be a valid decimal`);
    }

    return normalized;
  }

  private normalizeNullableString(value: string | null | undefined) {
    if (value === null || value === undefined) {
      return null;
    }

    const normalized = value.trim();
    return normalized || null;
  }

  private normalizeNullableUrl(value: string | null | undefined, field: string) {
    const normalized = this.normalizeNullableString(value);
    if (!normalized) {
      return null;
    }

    try {
      const url = new URL(normalized);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error('invalid protocol');
      }
      return url.toString();
    } catch {
      throw new BadRequestException(`${field} must be a valid http(s) URL`);
    }
  }

  private resolveEncryptedField(
    existingValue: string | null | undefined,
    newValue: string | null | undefined,
    clearValue = false
  ) {
    if (clearValue) {
      return null;
    }

    if (newValue === undefined) {
      return existingValue ?? null;
    }

    return newValue ? this.fieldEncryptionService.encrypt(newValue) : null;
  }

  private resolveSecretTail(
    existingValue: string | null | undefined,
    newValue: string | null | undefined,
    clearValue = false
  ) {
    if (clearValue) {
      return null;
    }

    if (newValue === undefined) {
      return existingValue ?? null;
    }

    return newValue ? newValue.slice(-4) : null;
  }

  private normalizeDeliveryAdapterValue(value: unknown): CodeDeliveryAdapterValue {
    const data = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    return {
      endpointUrl: this.getNullableString((data as Record<string, unknown>).endpointUrl),
      authMode: this.parseDeliveryAdapterAuthMode((data as Record<string, unknown>).authMode),
      accessTokenEncrypted: this.getNullableString(
        (data as Record<string, unknown>).accessTokenEncrypted
      ),
      accessTokenTail: this.getNullableString((data as Record<string, unknown>).accessTokenTail),
      retryMaxAttempts: this.parseDeliveryAdapterInteger(
        (data as Record<string, unknown>).retryMaxAttempts,
        'retryMaxAttempts',
        1,
        DELIVERY_ADAPTER_MAX_RETRY_MAX_ATTEMPTS
      ),
      retryDelayMs: this.parseDeliveryAdapterInteger(
        (data as Record<string, unknown>).retryDelayMs,
        'retryDelayMs',
        0,
        DELIVERY_ADAPTER_MAX_RETRY_DELAY_MS
      ),
      rateLimitMaxPerMinute: this.parseDeliveryAdapterInteger(
        (data as Record<string, unknown>).rateLimitMaxPerMinute,
        'rateLimitMaxPerMinute',
        0,
        DELIVERY_ADAPTER_MAX_RATE_LIMIT_MAX_PER_MINUTE,
        DELIVERY_ADAPTER_DEFAULT_RATE_LIMIT_MAX_PER_MINUTE
      ),
      updatedAt: this.getNullableString((data as Record<string, unknown>).updatedAt)
    };
  }

  private getNullableString(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private toAuditJson(data: unknown) {
    return JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue;
  }

  private async findSourcePlatformOrThrow(id: string) {
    const sourcePlatform = await this.prisma.sourcePlatform.findFirst({
      where: {
        id,
        deletedAt: null
      }
    });

    if (!sourcePlatform) {
      throw new NotFoundException('Source platform not found');
    }

    return sourcePlatform;
  }

  private buildOrderBy(query: ListSourcePlatformsQuery) {
    const sortField = query.sortBy ? SOURCE_PLATFORM_SORT_FIELDS[query.sortBy] : undefined;
    if (!sortField) {
      return [{ createdAt: 'desc' as const }];
    }

    const direction = query.sortOrder === 'asc' ? 'asc' : 'desc';
    const orderBy: Prisma.SourcePlatformOrderByWithRelationInput[] = [
      {
        [sortField]: direction
      }
    ];

    if (sortField !== 'createdAt') {
      orderBy.push({ createdAt: 'desc' });
    }

    return orderBy;
  }

  private toResponse(sourcePlatform: SourcePlatform) {
    return {
      id: sourcePlatform.id,
      name: sourcePlatform.name,
      feeRate: sourcePlatform.feeRate.toString(),
      feeFixed: sourcePlatform.feeFixed.toString(),
      status: sourcePlatform.status,
      remark: sourcePlatform.remark,
      createdAt: sourcePlatform.createdAt,
      updatedAt: sourcePlatform.updatedAt
    };
  }

  private toDeliveryAdapterResponse(
    sourcePlatform: SourcePlatform,
    value: CodeDeliveryAdapterValue,
    updatedAt: Date | null
  ) {
    const endpointUrl = value.endpointUrl ?? null;
    const hasAccessToken = Boolean(value.accessTokenEncrypted);
    return {
      platformId: sourcePlatform.id,
      platformName: sourcePlatform.name,
      configured: Boolean(endpointUrl && (value.authMode === 'none' || hasAccessToken)),
      endpointUrl,
      authMode: value.authMode ?? 'bearer',
      hasAccessToken,
      accessTokenTail: value.accessTokenTail ?? null,
      retryMaxAttempts: value.retryMaxAttempts ?? DELIVERY_ADAPTER_DEFAULT_RETRY_MAX_ATTEMPTS,
      retryDelayMs: value.retryDelayMs ?? DELIVERY_ADAPTER_DEFAULT_RETRY_DELAY_MS,
      rateLimitMaxPerMinute:
        value.rateLimitMaxPerMinute ?? DELIVERY_ADAPTER_DEFAULT_RATE_LIMIT_MAX_PER_MINUTE,
      updatedAt
    };
  }
}
