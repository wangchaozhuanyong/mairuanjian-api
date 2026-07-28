import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import {
  IdBusinessV2OptionStatus,
  IdBusinessV2OptionType,
  Prisma as PrismaNamespace
} from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { TimedMemoryCache } from '../../common/cache/timed-memory-cache';
import { getPagination, type PaginationQuery } from '../../common/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { CreateIdBusinessV2OptionDto } from './dto/create-id-business-v2-option.dto';
import type { UpdateIdBusinessV2OptionDto } from './dto/update-id-business-v2-option.dto';
import {
  ID_BUSINESS_V2_OPTION_TYPE_MAP,
  ID_BUSINESS_V2_OPTION_TYPES,
  ID_BUSINESS_V2_SYSTEM_STATUS_CODES
} from './id-business-v2-options.constants';

interface ListIdBusinessV2OptionsQuery extends PaginationQuery {
  keyword?: string;
  type?: string;
  status?: string;
  parentId?: string;
  sortBy?: string;
  sortOrder?: string;
}

const OPTION_INCLUDE = {
  parent: {
    select: {
      id: true,
      type: true,
      name: true
    }
  },
  countryOption: {
    select: {
      id: true,
      type: true,
      code: true,
      name: true,
      currencyCode: true
    }
  },
  _count: {
    select: {
      children: {
        where: {
          deletedAt: null
        }
      },
      servicesByCountry: {
        where: {
          deletedAt: null
        }
      },
      accountsByCountry: {
        where: {
          deletedAt: null
        }
      }
    }
  }
} satisfies Prisma.IdBusinessV2OptionInclude;

type OptionWithRelations = Prisma.IdBusinessV2OptionGetPayload<{
  include: typeof OPTION_INCLUDE;
}>;

const OPTION_SORT_FIELDS: Record<string, keyof Prisma.IdBusinessV2OptionOrderByWithRelationInput> =
  {
    name: 'name',
    sortOrder: 'sortOrder',
    status: 'status',
    createdAt: 'createdAt',
    updatedAt: 'updatedAt'
  };
const OPTION_SELECTOR_CACHE_TTL_MS = 5 * 60_000;
const DEFAULT_OPTION_PAGE_SIZE = 20;

@Injectable()
export class IdBusinessV2OptionsService {
  private readonly selectorCache = new TimedMemoryCache();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService
  ) {}

  async list(query: ListIdBusinessV2OptionsQuery) {
    const pagination = getPagination(query);
    const type = this.parseType(query.type, false);
    const status = this.parseStatus(query.status, false);
    const keyword = this.normalizeNullableString(query.keyword);
    const where: Prisma.IdBusinessV2OptionWhereInput = {
      deletedAt: null,
      type: type ?? undefined,
      status: status ?? undefined,
      parentId:
        query.parentId === 'root'
          ? null
          : (this.normalizeNullableString(query.parentId) ?? undefined),
      OR: keyword
        ? [
            { name: { contains: keyword, mode: 'insensitive' } },
            { code: { contains: keyword, mode: 'insensitive' } },
            { remark: { contains: keyword, mode: 'insensitive' } }
          ]
        : undefined
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.idBusinessV2Option.findMany({
        where,
        include: OPTION_INCLUDE,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: this.buildOrderBy(query)
      }),
      this.prisma.idBusinessV2Option.count({ where })
    ]);

    return {
      items: items.map((item) => this.toResponse(item)),
      total,
      page: pagination.page,
      pageSize: pagination.pageSize
    };
  }

  async listDefaultPages() {
    const pageQueries = ID_BUSINESS_V2_OPTION_TYPES.map((definition) =>
      this.prisma.idBusinessV2Option.findMany({
        where: {
          type: definition.type,
          deletedAt: null
        },
        include: OPTION_INCLUDE,
        take: DEFAULT_OPTION_PAGE_SIZE,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
      })
    );
    const countQuery = this.prisma.idBusinessV2Option.groupBy({
      by: ['type'],
      where: {
        deletedAt: null
      },
      _count: {
        _all: true
      }
    });
    const results = await this.prisma.$transaction([...pageQueries, countQuery]);
    const pages = results.slice(0, ID_BUSINESS_V2_OPTION_TYPES.length) as OptionWithRelations[][];
    const counts = results.at(-1) as Array<{
      type: IdBusinessV2OptionType;
      _count: { _all: number };
    }>;
    const countByType = new Map(counts.map((item) => [item.type, item._count._all]));

    return Object.fromEntries(
      ID_BUSINESS_V2_OPTION_TYPES.map((definition, index) => [
        definition.type,
        {
          items: (pages[index] ?? []).map((item) => this.toResponse(item)),
          total: countByType.get(definition.type) ?? 0,
          page: 1,
          pageSize: DEFAULT_OPTION_PAGE_SIZE
        }
      ])
    ) as Record<
      IdBusinessV2OptionType,
      {
        items: ReturnType<IdBusinessV2OptionsService['toResponse']>[];
        total: number;
        page: number;
        pageSize: number;
      }
    >;
  }

  listTypes() {
    return {
      items: ID_BUSINESS_V2_OPTION_TYPES,
      systemStatusCodes: ID_BUSINESS_V2_SYSTEM_STATUS_CODES
    };
  }

  async listSelectors(typeValue?: string, parentIdValue?: string) {
    const type = this.parseType(typeValue, true);
    const parentId = this.normalizeNullableString(parentIdValue);
    return this.selectorCache.getOrSet(
      `${type}:${parentId ?? ''}`,
      OPTION_SELECTOR_CACHE_TTL_MS,
      () => this.listSelectorsUncached(type, parentId)
    );
  }

  private async listSelectorsUncached(type: IdBusinessV2OptionType, parentId: string | null) {
    const items = await this.prisma.idBusinessV2Option.findMany({
      where: {
        type,
        parentId: parentId ?? undefined,
        status: 'active',
        deletedAt: null,
        businessAmount:
          type === 'service'
            ? {
                gt: 0
              }
            : undefined,
        parent:
          type === 'service'
            ? {
                is: {
                  type: 'business_category',
                  status: 'active',
                  deletedAt: null
                }
              }
            : undefined,
        countryOption:
          type === 'service'
            ? {
                is: {
                  type: 'country',
                  status: 'active',
                  deletedAt: null,
                  currencyCode: {
                    not: null
                  }
                }
              }
            : undefined
      },
      select: {
        id: true,
        type: true,
        code: true,
        name: true,
        parentId: true,
        countryOptionId: true,
        businessAmount: true,
        currencyCode: true,
        parent: {
          select: {
            id: true,
            name: true
          }
        },
        countryOption: {
          select: {
            id: true,
            name: true,
            currencyCode: true
          }
        }
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
    });

    return {
      items: items.map((item) => ({
        ...item,
        businessAmount: item.businessAmount?.toString() ?? null,
        currencyCode:
          item.type === 'service' ? (item.countryOption?.currencyCode ?? null) : item.currencyCode,
        country: item.countryOption
      }))
    };
  }

  async getBusinessTree() {
    const [countries, categories, services] = await this.prisma.$transaction([
      this.prisma.idBusinessV2Option.findMany({
        where: {
          type: 'country',
          status: 'active',
          deletedAt: null
        },
        select: {
          id: true,
          code: true,
          name: true,
          currencyCode: true
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }]
      }),
      this.prisma.idBusinessV2Option.findMany({
        where: {
          type: 'business_category',
          status: 'active',
          deletedAt: null,
          parentId: null
        },
        select: {
          id: true,
          code: true,
          name: true
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }]
      }),
      this.prisma.idBusinessV2Option.findMany({
        where: {
          type: 'service',
          status: 'active',
          deletedAt: null,
          parent: {
            is: {
              type: 'business_category',
              status: 'active',
              deletedAt: null
            }
          },
          countryOption: {
            is: {
              type: 'country',
              status: 'active',
              deletedAt: null
            }
          }
        },
        select: {
          id: true,
          code: true,
          name: true,
          parentId: true,
          countryOptionId: true,
          businessAmount: true,
          countryOption: {
            select: {
              currencyCode: true
            }
          }
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }]
      })
    ]);

    return {
      items: countries.map((country) => ({
        ...country,
        children: categories
          .map((category) => ({
            ...category,
            children: services
              .filter(
                (service) =>
                  service.countryOptionId === country.id && service.parentId === category.id
              )
              .map((service) => ({
                id: service.id,
                code: service.code,
                name: service.name,
                businessAmount: service.businessAmount?.toString() ?? '0',
                currencyCode: service.countryOption?.currencyCode ?? null
              }))
          }))
          .filter((category) => category.children.length > 0)
      }))
    };
  }

  async get(id: string) {
    const option = await this.findOptionOrThrow(id);
    return this.toResponse(option);
  }

  async requireActiveOption(
    idValue: string | null | undefined,
    type: IdBusinessV2OptionType,
    label: string,
    optional = false
  ) {
    const id = this.normalizeNullableString(idValue);
    if (!id) {
      if (optional) return null;
      throw new BadRequestException(`${label}不能为空`);
    }

    const option = await this.prisma.idBusinessV2Option.findFirst({
      where: {
        id,
        type,
        status: 'active',
        deletedAt: null
      },
      select: {
        id: true,
        type: true,
        code: true,
        name: true,
        parentId: true
      }
    });

    if (!option) {
      throw new BadRequestException(`${label}不存在或已停用`);
    }

    return option;
  }

  async requireActiveOptions(
    idValues: string[] | null | undefined,
    type: IdBusinessV2OptionType,
    label: string
  ) {
    const ids = [
      ...new Set(
        (idValues ?? [])
          .map((value) => this.normalizeNullableString(value))
          .filter((value): value is string => Boolean(value))
      )
    ];
    if (!ids.length) return [];

    const options = await this.prisma.idBusinessV2Option.findMany({
      where: {
        id: { in: ids },
        type,
        status: 'active',
        deletedAt: null
      },
      select: {
        id: true,
        type: true,
        code: true,
        name: true,
        parentId: true
      }
    });

    if (options.length !== ids.length) {
      throw new BadRequestException(`${label}包含不存在或已停用的选项`);
    }

    const optionMap = new Map(options.map((option) => [option.id, option]));
    return ids.map((id) => optionMap.get(id)!);
  }

  async create(dto: CreateIdBusinessV2OptionDto, operator?: AuthenticatedUser) {
    const type = this.parseType(dto.type, true);
    const name = this.normalizeName(dto.name);
    const parent = await this.validateParent(type, dto.parentId);
    const businessDetails = await this.normalizeBusinessDetails(type, {
      countryOptionId: dto.countryOptionId,
      businessAmount: dto.businessAmount,
      currencyCode: dto.currencyCode
    });
    const fees = this.normalizeFees(type, dto.fixedFee, dto.percentageFee);
    const uniqueKey = this.buildUniqueKey(
      type,
      parent?.id ?? null,
      businessDetails.countryOption?.id ?? null,
      name
    );

    await this.assertUniqueKeyAvailable(uniqueKey);

    const option = await this.createOption({
      type,
      name,
      parentId: parent?.id ?? null,
      countryOptionId: businessDetails.countryOption?.id ?? null,
      businessAmount: businessDetails.businessAmount,
      currencyCode: businessDetails.currencyCode,
      fixedFee: fees.fixedFee,
      percentageFee: fees.percentageFee,
      sortOrder: this.normalizeSortOrder(dto.sortOrder),
      status: this.parseStatus(dto.status, false) ?? 'active',
      remark: this.normalizeNullableString(dto.remark),
      uniqueKey,
      operatorId: operator?.id
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'id_business_v2_options',
      action: 'id_business_v2.option.create',
      objectType: 'id_business_v2_option',
      objectId: option.id,
      afterData: this.toAuditJson(this.toResponse(option)),
      remark: `创建 V2 选项：${option.name}`
    });

    this.selectorCache.clear();
    return this.toResponse(option);
  }

  async update(id: string, dto: UpdateIdBusinessV2OptionDto, operator?: AuthenticatedUser) {
    const existing = await this.findOptionOrThrow(id);
    this.assertMutable(existing);

    const name = dto.name === undefined ? existing.name : this.normalizeName(dto.name);
    const parent =
      dto.parentId === undefined
        ? existing.parent
        : await this.validateParent(existing.type, dto.parentId, existing.id);
    const parentId = parent?.id ?? null;
    const businessDetails = await this.normalizeBusinessDetails(existing.type, {
      countryOptionId:
        dto.countryOptionId === undefined ? existing.countryOptionId : dto.countryOptionId,
      businessAmount:
        dto.businessAmount === undefined ? existing.businessAmount?.toString() : dto.businessAmount,
      currencyCode: dto.currencyCode === undefined ? existing.currencyCode : dto.currencyCode
    });
    const uniqueKey = this.buildUniqueKey(
      existing.type,
      parentId,
      businessDetails.countryOption?.id ?? null,
      name
    );

    if (uniqueKey !== existing.uniqueKey) {
      await this.assertUniqueKeyAvailable(uniqueKey, existing.id);
    }

    const status = dto.status === undefined ? existing.status : this.parseStatus(dto.status, true);
    if (status === 'disabled') {
      await this.assertNoChildren(existing.id, '停用', true);
    }

    const fees = this.normalizeFees(
      existing.type,
      dto.fixedFee === undefined ? existing.fixedFee.toString() : dto.fixedFee,
      dto.percentageFee === undefined ? existing.percentageFee.toString() : dto.percentageFee
    );

    const option = await this.updateOption(existing.id, {
      name,
      parentId,
      countryOptionId: businessDetails.countryOption?.id ?? null,
      businessAmount: businessDetails.businessAmount,
      currencyCode: businessDetails.currencyCode,
      fixedFee: fees.fixedFee,
      percentageFee: fees.percentageFee,
      sortOrder:
        dto.sortOrder === undefined ? existing.sortOrder : this.normalizeSortOrder(dto.sortOrder),
      status,
      remark: dto.remark === undefined ? existing.remark : this.normalizeNullableString(dto.remark),
      uniqueKey,
      operatorId: operator?.id
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'id_business_v2_options',
      action: 'id_business_v2.option.update',
      objectType: 'id_business_v2_option',
      objectId: option.id,
      beforeData: this.toAuditJson(this.toResponse(existing)),
      afterData: this.toAuditJson(this.toResponse(option)),
      remark: `修改 V2 选项：${existing.name}`
    });

    this.selectorCache.clear();
    return this.toResponse(option);
  }

  async remove(id: string, operator?: AuthenticatedUser) {
    const existing = await this.findOptionOrThrow(id);
    this.assertMutable(existing);
    await this.assertNoChildren(existing.id, '删除', false);

    await this.prisma.idBusinessV2Option.update({
      where: { id: existing.id },
      data: {
        uniqueKey: `deleted:${existing.id}:${existing.uniqueKey}`,
        deletedAt: new Date(),
        updatedByUserId: operator?.id
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'id_business_v2_options',
      action: 'id_business_v2.option.delete',
      objectType: 'id_business_v2_option',
      objectId: existing.id,
      beforeData: this.toAuditJson(this.toResponse(existing)),
      remark: `删除 V2 选项：${existing.name}`
    });

    this.selectorCache.clear();
    return { deleted: true };
  }

  private async createOption(input: {
    type: IdBusinessV2OptionType;
    name: string;
    parentId: string | null;
    countryOptionId: string | null;
    businessAmount: string | null;
    currencyCode: string | null;
    fixedFee: string;
    percentageFee: string;
    sortOrder: number;
    status: IdBusinessV2OptionStatus;
    remark: string | null;
    uniqueKey: string;
    operatorId?: string;
  }) {
    try {
      return await this.prisma.idBusinessV2Option.create({
        data: {
          type: input.type,
          code: `${input.type}_${randomUUID().replaceAll('-', '').slice(0, 16)}`,
          name: input.name,
          uniqueKey: input.uniqueKey,
          parentId: input.parentId,
          countryOptionId: input.countryOptionId,
          businessAmount: input.businessAmount,
          currencyCode: input.currencyCode,
          fixedFee: input.fixedFee,
          percentageFee: input.percentageFee,
          sortOrder: input.sortOrder,
          status: input.status,
          remark: input.remark,
          createdByUserId: input.operatorId,
          updatedByUserId: input.operatorId
        },
        include: OPTION_INCLUDE
      });
    } catch (error) {
      this.rethrowUniqueConstraint(error);
    }
  }

  private async updateOption(
    id: string,
    input: {
      name: string;
      parentId: string | null;
      countryOptionId: string | null;
      businessAmount: string | null;
      currencyCode: string | null;
      fixedFee: string;
      percentageFee: string;
      sortOrder: number;
      status: IdBusinessV2OptionStatus;
      remark: string | null;
      uniqueKey: string;
      operatorId?: string;
    }
  ) {
    try {
      return await this.prisma.idBusinessV2Option.update({
        where: { id },
        data: {
          name: input.name,
          uniqueKey: input.uniqueKey,
          parentId: input.parentId,
          countryOptionId: input.countryOptionId,
          businessAmount: input.businessAmount,
          currencyCode: input.currencyCode,
          fixedFee: input.fixedFee,
          percentageFee: input.percentageFee,
          sortOrder: input.sortOrder,
          status: input.status,
          remark: input.remark,
          updatedByUserId: input.operatorId
        },
        include: OPTION_INCLUDE
      });
    } catch (error) {
      this.rethrowUniqueConstraint(error);
    }
  }

  private async findOptionOrThrow(id: string) {
    const option = await this.prisma.idBusinessV2Option.findFirst({
      where: {
        id,
        deletedAt: null
      },
      include: OPTION_INCLUDE
    });

    if (!option) {
      throw new NotFoundException('V2 选项不存在或已删除');
    }

    return option;
  }

  private async validateParent(
    type: IdBusinessV2OptionType,
    parentIdValue?: string | null,
    currentId?: string
  ) {
    const definition = ID_BUSINESS_V2_OPTION_TYPE_MAP.get(type);
    const parentId = this.normalizeNullableString(parentIdValue);

    if (!definition?.parentType) {
      if (parentId) {
        throw new BadRequestException('当前选项类型不允许设置上级选项');
      }
      return null;
    }

    if (!parentId) {
      throw new BadRequestException(`${definition.label}必须选择上级选项`);
    }

    if (parentId === currentId) {
      throw new BadRequestException('选项不能将自己设为上级');
    }

    const parent = await this.prisma.idBusinessV2Option.findFirst({
      where: {
        id: parentId,
        type: definition.parentType,
        status: 'active',
        deletedAt: null
      },
      select: {
        id: true,
        type: true,
        name: true
      }
    });

    if (!parent) {
      const parentLabel = ID_BUSINESS_V2_OPTION_TYPE_MAP.get(definition.parentType)?.label;
      throw new BadRequestException(`请选择有效且已启用的${parentLabel ?? '上级选项'}`);
    }

    return parent;
  }

  private async assertUniqueKeyAvailable(uniqueKey: string, excludeId?: string) {
    const duplicate = await this.prisma.idBusinessV2Option.findFirst({
      where: {
        uniqueKey,
        deletedAt: null,
        id: excludeId ? { not: excludeId } : undefined
      },
      select: { id: true }
    });

    if (duplicate) {
      throw new ConflictException('同一类型和上级下已存在同名选项');
    }
  }

  private async assertNoChildren(id: string, action: string, activeOnly: boolean) {
    const [childCount, accountCount] = await this.prisma.$transaction([
      this.prisma.idBusinessV2Option.count({
        where: {
          OR: [{ parentId: id }, { countryOptionId: id }],
          status: activeOnly ? 'active' : undefined,
          deletedAt: null
        }
      }),
      this.prisma.idBusinessV2Account.count({
        where: {
          countryOptionId: id,
          recordStatus: activeOnly ? 'active' : undefined,
          deletedAt: null
        }
      })
    ]);

    if (childCount > 0) {
      throw new ConflictException(`请先停用或删除下级选项，再${action}当前选项`);
    }
    if (accountCount > 0) {
      throw new ConflictException(`该国家仍有 ID 资料使用，不能${action}`);
    }
  }

  private assertMutable(option: OptionWithRelations) {
    if (option.isSystem) {
      throw new ConflictException('系统固定选项不能修改或删除');
    }
  }

  private normalizeFees(
    type: IdBusinessV2OptionType,
    fixedFeeValue?: string | number,
    percentageFeeValue?: string | number
  ) {
    const fixedFee = this.normalizeDecimal(fixedFeeValue, '固定手续费', 4);
    const percentageFee = this.normalizeDecimal(percentageFeeValue, '百分比手续费', 4);
    const supportsFees = ID_BUSINESS_V2_OPTION_TYPE_MAP.get(type)?.supportsFees;

    if (!supportsFees && (fixedFee !== '0' || percentageFee !== '0')) {
      throw new BadRequestException('只有结算平台可以设置手续费');
    }

    if (new PrismaNamespace.Decimal(percentageFee).greaterThan(100)) {
      throw new BadRequestException('百分比手续费不能超过 100%');
    }

    return { fixedFee, percentageFee };
  }

  private async normalizeBusinessDetails(
    type: IdBusinessV2OptionType,
    values: {
      countryOptionId?: string | null;
      businessAmount?: string | number | Prisma.Decimal | null;
      currencyCode?: string | null;
    }
  ) {
    const countryOptionId = this.normalizeNullableString(values.countryOptionId);
    const hasBusinessAmount =
      values.businessAmount !== undefined &&
      values.businessAmount !== null &&
      values.businessAmount !== '';
    const currencyCode = this.normalizeCurrencyCode(values.currencyCode);

    if (type === 'country') {
      if (countryOptionId || hasBusinessAmount) {
        throw new BadRequestException('国家不能设置业务国家或业务金额');
      }
      if (!currencyCode) {
        throw new BadRequestException('国家必须设置默认货币');
      }
      return {
        countryOption: null,
        businessAmount: null,
        currencyCode
      };
    }

    if (type === 'service') {
      if (!countryOptionId) {
        throw new BadRequestException('开通业务必须选择上级国家');
      }
      if (currencyCode) {
        throw new BadRequestException('开通业务货币由上级国家自动确定');
      }
      const countryOption = await this.prisma.idBusinessV2Option.findFirst({
        where: {
          id: countryOptionId,
          type: 'country',
          status: 'active',
          deletedAt: null
        },
        select: {
          id: true,
          type: true,
          code: true,
          name: true,
          currencyCode: true
        }
      });
      if (!countryOption?.currencyCode) {
        throw new BadRequestException('请选择已设置默认货币且已启用的国家');
      }
      const businessAmount = this.normalizeDecimal(
        values.businessAmount ?? undefined,
        '业务金额',
        4
      );
      if (new PrismaNamespace.Decimal(businessAmount).lessThanOrEqualTo(0)) {
        throw new BadRequestException('业务金额必须大于 0');
      }
      return {
        countryOption,
        businessAmount,
        currencyCode: null
      };
    }

    if (countryOptionId || hasBusinessAmount || currencyCode) {
      throw new BadRequestException('当前选项类型不允许设置国家、业务金额或货币');
    }
    return {
      countryOption: null,
      businessAmount: null,
      currencyCode: null
    };
  }

  private normalizeCurrencyCode(value: unknown) {
    const normalized = this.normalizeNullableString(value)?.toUpperCase() ?? null;
    if (normalized && !/^[A-Z]{3}$/.test(normalized)) {
      throw new BadRequestException('货币代码必须是 3 位英文字母');
    }
    return normalized;
  }

  private normalizeDecimal(
    value: string | number | Prisma.Decimal | undefined,
    field: string,
    scale: number
  ) {
    if (value === undefined || value === '') {
      return '0';
    }

    const normalized = String(value).trim();
    const pattern = new RegExp(`^\\d+(\\.\\d{1,${scale}})?$`);
    if (!pattern.test(normalized)) {
      throw new BadRequestException(`${field}必须是最多 ${scale} 位小数的非负数字`);
    }

    const decimal = new PrismaNamespace.Decimal(normalized);
    if (decimal.greaterThan('99999999999999')) {
      throw new BadRequestException(`${field}数值过大`);
    }

    return decimal.toString();
  }

  private normalizeSortOrder(value: string | number | undefined) {
    if (value === undefined || value === '') {
      return 0;
    }

    const normalized = Number(value);
    if (!Number.isInteger(normalized) || normalized < 0 || normalized > 99999) {
      throw new BadRequestException('排序必须是 0 到 99999 之间的整数');
    }

    return normalized;
  }

  private normalizeName(value: unknown) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException('选项名称不能为空');
    }

    const normalized = value.trim().replace(/\s+/g, ' ');
    if (normalized.length > 160) {
      throw new BadRequestException('选项名称不能超过 160 个字符');
    }

    return normalized;
  }

  private normalizeNullableString(value: unknown) {
    if (typeof value !== 'string') {
      return null;
    }

    const normalized = value.trim();
    return normalized || null;
  }

  private parseType(value: unknown, required: true): IdBusinessV2OptionType;
  private parseType(value: unknown, required: false): IdBusinessV2OptionType | undefined;
  private parseType(value: unknown, required: boolean) {
    if ((value === undefined || value === null || value === '') && !required) {
      return undefined;
    }

    if (
      typeof value === 'string' &&
      Object.values(IdBusinessV2OptionType).includes(value as IdBusinessV2OptionType) &&
      ID_BUSINESS_V2_OPTION_TYPE_MAP.has(value as IdBusinessV2OptionType)
    ) {
      return value as IdBusinessV2OptionType;
    }

    throw new BadRequestException('选项类型不正确');
  }

  private parseStatus(value: unknown, required: true): IdBusinessV2OptionStatus;
  private parseStatus(value: unknown, required: false): IdBusinessV2OptionStatus | undefined;
  private parseStatus(value: unknown, required: boolean) {
    if ((value === undefined || value === null || value === '') && !required) {
      return undefined;
    }

    if (
      typeof value === 'string' &&
      Object.values(IdBusinessV2OptionStatus).includes(value as IdBusinessV2OptionStatus)
    ) {
      return value as IdBusinessV2OptionStatus;
    }

    throw new BadRequestException('选项状态不正确');
  }

  private buildUniqueKey(
    type: IdBusinessV2OptionType,
    parentId: string | null,
    countryOptionId: string | null,
    name: string
  ) {
    const scope =
      type === 'service'
        ? `${countryOptionId ?? 'country-missing'}:${parentId ?? 'category-missing'}`
        : (parentId ?? 'root');
    return `${type}:${scope}:${name.toLocaleLowerCase('zh-CN')}`;
  }

  private buildOrderBy(query: ListIdBusinessV2OptionsQuery) {
    const sortField = query.sortBy ? OPTION_SORT_FIELDS[query.sortBy] : undefined;
    const direction = query.sortOrder === 'desc' ? 'desc' : 'asc';

    if (!sortField) {
      return [{ sortOrder: 'asc' as const }, { name: 'asc' as const }];
    }

    return [{ [sortField]: direction }, { id: 'asc' as const }];
  }

  private rethrowUniqueConstraint(error: unknown): never {
    if (error instanceof PrismaNamespace.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('同一类型和上级下已存在同名选项');
    }

    throw error;
  }

  private toResponse(option: OptionWithRelations) {
    const typeDefinition = ID_BUSINESS_V2_OPTION_TYPE_MAP.get(option.type);
    return {
      id: option.id,
      type: option.type,
      typeLabel: typeDefinition?.label ?? option.type,
      code: option.code,
      name: option.name,
      parentId: option.parentId,
      parent: option.parent,
      countryOptionId: option.countryOptionId,
      country: option.countryOption,
      businessAmount: option.businessAmount?.toString() ?? null,
      currencyCode:
        option.type === 'service'
          ? (option.countryOption?.currencyCode ?? null)
          : option.currencyCode,
      fixedFee: option.fixedFee.toString(),
      percentageFee: option.percentageFee.toString(),
      sortOrder: option.sortOrder,
      status: option.status,
      isSystem: option.isSystem,
      remark: option.remark,
      childCount:
        option._count.children + option._count.servicesByCountry + option._count.accountsByCountry,
      createdAt: option.createdAt.toISOString(),
      updatedAt: option.updatedAt.toISOString()
    };
  }

  private toAuditJson(data: unknown) {
    return JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue;
  }
}
