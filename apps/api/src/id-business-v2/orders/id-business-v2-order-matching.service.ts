import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma as PrismaNamespace } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { IdBusinessV2BalanceCalculatorService } from '../balances/id-business-v2-balance-calculator.service';

export interface FindIdBusinessV2OrderCandidatesQuery {
  serviceOptionId?: string;
  balanceAmount?: string;
  limit?: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BALANCE = new PrismaNamespace.Decimal('99999999999999.9999');
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const ACTIVE_RENEWAL_OPERATION_STATUSES = [
  'waiting_worker',
  'processing',
  'waiting_verification',
  'waiting_manual',
  'external_succeeded_pending_settlement'
] as const;

const MATCHING_ACCOUNT_SELECT = {
  id: true,
  sortOrder: true,
  appleIdMasked: true,
  currentBalance: true,
  balanceCostAmount: true,
  purchaseCost: true,
  updatedAt: true,
  countryOption: {
    select: {
      id: true,
      code: true,
      name: true
    }
  },
  statusOption: {
    select: {
      id: true,
      code: true,
      name: true
    }
  }
} satisfies Prisma.IdBusinessV2AccountSelect;

type MatchingAccount = Prisma.IdBusinessV2AccountGetPayload<{
  select: typeof MATCHING_ACCOUNT_SELECT;
}>;

@Injectable()
export class IdBusinessV2OrderMatchingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balanceCalculator: IdBusinessV2BalanceCalculatorService
  ) {}

  async findCandidates(query: FindIdBusinessV2OrderCandidatesQuery) {
    const serviceOptionId = this.normalizeRequiredUuid(query.serviceOptionId, '业务');
    const requiredBalance = this.normalizeRequiredBalance(query.balanceAmount);
    const limit = this.normalizeLimit(query.limit);
    const context = await this.resolveMatchingContext(serviceOptionId);
    const evaluatedAt = new Date();

    const activeInCountryWhere: Prisma.IdBusinessV2AccountWhereInput = {
      deletedAt: null,
      recordStatus: 'active',
      countryOptionId: context.country.id
    };
    const normalStatusWhere: Prisma.IdBusinessV2AccountWhereInput = {
      ...activeInCountryWhere,
      statusOption: {
        is: {
          type: 'id_status',
          code: 'normal',
          status: 'active',
          deletedAt: null
        }
      }
    };
    const sufficientBalanceWhere: Prisma.IdBusinessV2AccountWhereInput = {
      ...normalStatusWhere,
      currentBalance: {
        gte: requiredBalance
      }
    };
    const availableWhere: Prisma.IdBusinessV2AccountWhereInput = {
      ...sufficientBalanceWhere,
      locks: {
        none: {
          status: 'active',
          expiresAt: {
            gt: evaluatedAt
          },
          OR: [
            {
              lockScope: 'global'
            },
            {
              lockScope: 'by_service',
              serviceOptionId
            }
          ]
        }
      },
      renewalOperations: {
        none: {
          status: {
            in: [...ACTIVE_RENEWAL_OPERATION_STATUSES]
          }
        }
      }
    };

    const [activeInCountry, normalStatus, sufficientBalance, available, accounts] =
      await this.prisma.$transaction([
        this.prisma.idBusinessV2Account.count({
          where: activeInCountryWhere
        }),
        this.prisma.idBusinessV2Account.count({
          where: normalStatusWhere
        }),
        this.prisma.idBusinessV2Account.count({
          where: sufficientBalanceWhere
        }),
        this.prisma.idBusinessV2Account.count({
          where: availableWhere
        }),
        this.prisma.idBusinessV2Account.findMany({
          where: availableWhere,
          select: MATCHING_ACCOUNT_SELECT,
          take: limit,
          orderBy: [
            {
              sortOrder: 'asc'
            },
            {
              currentBalance: 'asc'
            },
            {
              updatedAt: 'asc'
            },
            {
              id: 'asc'
            }
          ]
        })
      ]);

    return {
      criteria: {
        service: context.service,
        category: context.category,
        country: context.country,
        requiredBalance: requiredBalance.toString(),
        requiredStatusCode: 'normal',
        evaluatedAt
      },
      counts: {
        activeInCountry,
        normalStatus,
        sufficientBalance,
        available
      },
      selectedCandidateId: accounts[0]?.id ?? null,
      items: accounts.map((account) => this.toCandidateResponse(account, requiredBalance))
    };
  }

  private async resolveMatchingContext(serviceOptionId: string) {
    const service = await this.prisma.idBusinessV2Option.findFirst({
      where: {
        id: serviceOptionId,
        type: 'service',
        status: 'active',
        deletedAt: null,
        businessAmount: {
          gt: 0
        },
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
        parent: {
          select: {
            id: true,
            code: true,
            name: true
          }
        },
        countryOption: {
          select: {
            id: true,
            code: true,
            name: true
          }
        }
      }
    });
    const category = service?.parent;
    const country = service?.countryOption;
    if (!service || !category || !country) {
      throw new BadRequestException('业务不存在、已停用或没有完整的国家和分类');
    }

    return {
      service: {
        id: service.id,
        code: service.code,
        name: service.name
      },
      category: {
        id: category.id,
        code: category.code,
        name: category.name
      },
      country: {
        id: country.id,
        code: country.code,
        name: country.name
      }
    };
  }

  private normalizeRequiredBalance(value: unknown) {
    const normalized = this.normalizeNullableString(value);
    if (!normalized || !/^\d+(\.\d{1,4})?$/.test(normalized)) {
      throw new BadRequestException('消耗余额必须是最多 4 位小数的正数');
    }
    const balance = new PrismaNamespace.Decimal(normalized);
    if (balance.lessThanOrEqualTo(0)) {
      throw new BadRequestException('消耗余额必须大于 0');
    }
    if (balance.greaterThan(MAX_BALANCE)) {
      throw new BadRequestException('消耗余额数值过大');
    }
    return balance;
  }

  private normalizeLimit(value: unknown) {
    const normalized = this.normalizeNullableString(value);
    if (!normalized) return DEFAULT_LIMIT;
    const limit = Number(normalized);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new BadRequestException(`候选数量必须是 1 到 ${MAX_LIMIT} 的整数`);
    }
    return limit;
  }

  private normalizeRequiredUuid(value: unknown, label: string) {
    const normalized = this.normalizeNullableString(value);
    if (!normalized || !UUID_PATTERN.test(normalized)) {
      throw new BadRequestException(`${label}格式无效`);
    }
    return normalized;
  }

  private normalizeNullableString(value: unknown) {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new BadRequestException('参数格式无效');
    }
    return String(value).trim() || null;
  }

  private toCandidateResponse(account: MatchingAccount, requiredBalance: PrismaNamespace.Decimal) {
    return {
      id: account.id,
      sortOrder: account.sortOrder,
      appleIdMasked: account.appleIdMasked,
      country: account.countryOption,
      status: account.statusOption,
      currentBalance: account.currentBalance.toString(),
      balanceCostAmount: account.balanceCostAmount.toString(),
      averageCost: this.balanceCalculator
        .calculateAverageCost(account.currentBalance, account.balanceCostAmount)
        .toString(),
      purchaseCost: account.purchaseCost.toString(),
      balanceAfterMatch: account.currentBalance.minus(requiredBalance).toString(),
      updatedAt: account.updatedAt
    };
  }
}
