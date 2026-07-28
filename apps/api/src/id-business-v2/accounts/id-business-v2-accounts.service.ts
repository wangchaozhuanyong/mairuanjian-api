import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { IdBusinessV2Account, IdBusinessV2RecordStatus, Prisma } from '@prisma/client';
import { Prisma as PrismaNamespace } from '@prisma/client';
import { AuditLogsService } from '../../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { FieldEncryptionService } from '../../common/crypto/field-encryption.service';
import { getPagination, type PaginationQuery } from '../../common/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import { verifySensitiveAccessApproval } from '../../common/sensitive-access-approval';
import { IdBusinessV2BalanceCalculatorService } from '../balances/id-business-v2-balance-calculator.service';
import { IdBusinessV2OptionsService } from '../options/id-business-v2-options.service';
import type { CreateIdBusinessV2AccountDto } from './dto/create-id-business-v2-account.dto';
import type { ImportIdBusinessV2AccountsDto } from './dto/import-id-business-v2-accounts.dto';
import type {
  IdBusinessV2AccountSecretField,
  RevealIdBusinessV2AccountSecretDto
} from './dto/reveal-id-business-v2-account-secret.dto';
import type { UpdateIdBusinessV2AccountDto } from './dto/update-id-business-v2-account.dto';

export interface ListIdBusinessV2AccountsQuery extends PaginationQuery {
  keyword?: string;
  countryOptionId?: string;
  statusOptionId?: string;
  supplierOptionId?: string;
  recordStatus?: string;
  sortBy?: string;
  sortOrder?: string;
}

export interface AuditRequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

interface LockedAccountBalanceRow {
  id: string;
  currentBalance: PrismaNamespace.Decimal;
  balanceCostAmount: PrismaNamespace.Decimal;
}

interface SecretFieldConfig {
  field: IdBusinessV2AccountSecretField;
  permission: string;
  label: string;
}

const ACCOUNT_INCLUDE = {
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
      name: true,
      isSystem: true
    }
  },
  supplierOption: {
    select: {
      id: true,
      code: true,
      name: true
    }
  }
} satisfies Prisma.IdBusinessV2AccountInclude;

type AccountWithRelations = Prisma.IdBusinessV2AccountGetPayload<{
  include: typeof ACCOUNT_INCLUDE;
}>;

const ACCOUNT_SORT_FIELDS: Record<
  string,
  keyof Prisma.IdBusinessV2AccountOrderByWithRelationInput
> = {
  sortOrder: 'sortOrder',
  appleId: 'appleIdMasked',
  currentBalance: 'currentBalance',
  balanceCostAmount: 'balanceCostAmount',
  purchaseCost: 'purchaseCost',
  recordStatus: 'recordStatus',
  createdAt: 'createdAt',
  updatedAt: 'updatedAt'
};

const MAX_ACCOUNT_IMPORT_ROWS = 500;
const MAX_ACCOUNT_EXPORT_ROWS = 10_000;

const SECRET_FIELDS: Record<IdBusinessV2AccountSecretField, SecretFieldConfig> = {
  appleId: {
    field: 'appleId',
    permission: 'apple.account.view_full',
    label: 'Apple ID 账号'
  },
  password: {
    field: 'password',
    permission: 'apple.secret.view_password',
    label: 'Apple ID 密码'
  },
  phone: {
    field: 'phone',
    permission: 'apple.secret.view_phone',
    label: '手机号码'
  },
  securityInfo: {
    field: 'securityInfo',
    permission: 'apple.secret.view_security',
    label: '密保资料'
  }
};

@Injectable()
export class IdBusinessV2AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
    private readonly fieldEncryptionService: FieldEncryptionService,
    private readonly optionsService: IdBusinessV2OptionsService,
    private readonly balanceCalculator: IdBusinessV2BalanceCalculatorService
  ) {}

  async list(query: ListIdBusinessV2AccountsQuery) {
    const result = await this.findList(query);
    return {
      ...result,
      items: result.items.map((account) => this.toResponse(account))
    };
  }

  private async findList(query: ListIdBusinessV2AccountsQuery) {
    const pagination = getPagination(query);
    const where = this.buildWhere(query);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.idBusinessV2Account.findMany({
        where,
        include: ACCOUNT_INCLUDE,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: this.buildOrderBy(query)
      }),
      this.prisma.idBusinessV2Account.count({ where })
    ]);

    return {
      items,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize
    };
  }

  async exportRows(query: ListIdBusinessV2AccountsQuery, operator?: AuthenticatedUser) {
    const where = this.buildWhere(query);
    const total = await this.prisma.idBusinessV2Account.count({ where });
    if (total > MAX_ACCOUNT_EXPORT_ROWS) {
      throw new BadRequestException(`单次最多导出 ${MAX_ACCOUNT_EXPORT_ROWS} 条 ID 资料`);
    }

    const accounts = await this.prisma.idBusinessV2Account.findMany({
      where,
      include: ACCOUNT_INCLUDE,
      orderBy: this.buildOrderBy(query)
    });
    const items = accounts.map((account) => this.toResponse(account));

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'id_business_v2_accounts',
      action: 'id_business_v2.account.export',
      objectType: 'id_business_v2_account',
      afterData: this.toAuditJson({
        count: items.length,
        containsSensitiveFields: false,
        filters: {
          hasKeyword: Boolean(this.normalizeNullableString(query.keyword)),
          countryOptionId: this.normalizeNullableString(query.countryOptionId),
          statusOptionId: this.normalizeNullableString(query.statusOptionId),
          supplierOptionId: this.normalizeNullableString(query.supplierOptionId),
          recordStatus: this.parseRecordStatus(query.recordStatus, false)
        }
      }),
      remark: `导出 V2 ID 脱敏资料：${items.length} 条`
    });

    return {
      items,
      total: items.length,
      containsSensitiveFields: false as const,
      exportedAt: new Date().toISOString()
    };
  }

  async importRows(dto: ImportIdBusinessV2AccountsDto, operator?: AuthenticatedUser) {
    if (!Array.isArray(dto?.rows) || dto.rows.length === 0) {
      throw new BadRequestException('导入数据不能为空');
    }
    if (dto.rows.length > MAX_ACCOUNT_IMPORT_ROWS) {
      throw new BadRequestException(`单次最多导入 ${MAX_ACCOUNT_IMPORT_ROWS} 条 ID 资料`);
    }

    const failures: Array<{ rowNumber: number; reason: string }> = [];
    let successCount = 0;

    for (const [index, input] of dto.rows.entries()) {
      const rowNumber = this.normalizeImportRowNumber(input?.rowNumber, index);
      try {
        if (!input || typeof input !== 'object') {
          throw new BadRequestException('行数据格式无效');
        }
        const accountDto = { ...input };
        delete accountDto.rowNumber;
        await this.create(accountDto, operator);
        successCount += 1;
      } catch (error) {
        failures.push({
          rowNumber,
          reason: this.getImportErrorMessage(error)
        });
      }
    }

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'id_business_v2_accounts',
      action: 'id_business_v2.account.import',
      objectType: 'id_business_v2_account',
      afterData: this.toAuditJson({
        totalCount: dto.rows.length,
        successCount,
        failedCount: failures.length,
        failedRowNumbers: failures.map((item) => item.rowNumber)
      }),
      remark: `导入 V2 ID：成功 ${successCount} 条，失败 ${failures.length} 条`
    });

    return {
      totalCount: dto.rows.length,
      successCount,
      failedCount: failures.length,
      failures
    };
  }

  async get(id: string) {
    return this.toResponse(await this.findAccountOrThrow(id));
  }

  async create(dto: CreateIdBusinessV2AccountDto, operator?: AuthenticatedUser) {
    const appleId = this.normalizeAppleId(dto.appleId, true)!;
    const appleIdHash = this.fieldEncryptionService.hash(appleId)!;
    await this.assertAppleIdAvailable(appleIdHash);

    const country = await this.optionsService.requireActiveOption(
      dto.countryOptionId,
      'country',
      '国家'
    );
    const status = await this.optionsService.requireActiveOption(
      dto.statusOptionId,
      'id_status',
      'ID 状态'
    );
    const supplier = await this.optionsService.requireActiveOption(
      dto.supplierOptionId,
      'id_supplier',
      'ID 供应商',
      true
    );
    const phone = this.normalizePhone(dto.phone);
    const openingBalance = this.balanceCalculator.normalizeSnapshot(
      dto.currentBalance ?? '0',
      dto.balanceCostAmount ?? '0'
    );
    if (!openingBalance.currentBalance.equals(0) || !openingBalance.balanceCostAmount.equals(0)) {
      this.assertBalanceAdjustmentPermission(operator);
    }

    const account = await this.prisma.$transaction(async (tx) => {
      const created = await tx.idBusinessV2Account.create({
        data: {
          appleIdEncrypted: this.fieldEncryptionService.encrypt(appleId)!,
          appleIdHash,
          appleIdMasked: this.maskAppleId(appleId),
          passwordEncrypted: this.fieldEncryptionService.encrypt(
            this.normalizeNullableString(dto.password)
          ),
          phoneEncrypted: this.fieldEncryptionService.encrypt(phone),
          phoneHash: this.fieldEncryptionService.hash(phone),
          phoneMasked: this.maskPhone(phone),
          phoneTail: phone ? phone.slice(-8) : null,
          securityInfoEncrypted: this.fieldEncryptionService.encrypt(
            this.normalizeNullableString(dto.securityInfo)
          ),
          countryOptionId: country!.id,
          statusOptionId: status!.id,
          supplierOptionId: supplier?.id ?? null,
          currentBalance: openingBalance.currentBalance,
          balanceCostAmount: openingBalance.balanceCostAmount,
          purchaseCost: this.normalizeMoney(dto.purchaseCost, 'ID 购买成本'),
          sortOrder: this.normalizeSortOrder(dto.sortOrder),
          recordStatus: this.parseRecordStatus(dto.recordStatus, false) ?? 'active',
          remark: this.normalizeNullableString(dto.remark),
          createdByUserId: operator?.id,
          updatedByUserId: operator?.id
        },
        include: ACCOUNT_INCLUDE
      });

      if (!openingBalance.currentBalance.equals(0)) {
        await tx.idBusinessV2BalanceLedger.create({
          data: {
            accountId: created.id,
            giftCardId: null,
            orderId: null,
            entryType: 'opening_balance',
            direction: 'credit',
            balanceAmount: openingBalance.currentBalance,
            costAmount: openingBalance.balanceCostAmount,
            balanceBefore: '0',
            balanceAfter: openingBalance.currentBalance,
            costBefore: '0',
            costAfter: openingBalance.balanceCostAmount,
            averageCostBefore: '0',
            averageCostAfter: openingBalance.averageCost,
            reversalOfEntryId: null,
            idempotencyKey: `account-opening:${created.id}`,
            remark: 'ID 新增期初余额',
            createdByUserId: operator?.id
          }
        });
      }

      return created;
    });

    const response = this.toResponse(account);
    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'id_business_v2_accounts',
      action: 'id_business_v2.account.create',
      objectType: 'id_business_v2_account',
      objectId: account.id,
      afterData: this.toAuditJson(response),
      remark: `创建 V2 ID：${account.appleIdMasked}`
    });

    return response;
  }

  async update(id: string, dto: UpdateIdBusinessV2AccountDto, operator?: AuthenticatedUser) {
    const existing = await this.findAccountOrThrow(id);
    const appleId =
      dto.appleId === undefined ? undefined : this.normalizeAppleId(dto.appleId, true)!;
    const appleIdHash =
      appleId === undefined ? undefined : this.fieldEncryptionService.hash(appleId)!;
    if (appleIdHash && appleIdHash !== existing.appleIdHash) {
      await this.assertAppleIdAvailable(appleIdHash, existing.id);
    }
    const country =
      dto.countryOptionId === undefined
        ? undefined
        : await this.optionsService.requireActiveOption(dto.countryOptionId, 'country', '国家');
    const status =
      dto.statusOptionId === undefined
        ? undefined
        : await this.optionsService.requireActiveOption(dto.statusOptionId, 'id_status', 'ID 状态');
    const supplier =
      dto.supplierOptionId === undefined
        ? undefined
        : await this.optionsService.requireActiveOption(
            dto.supplierOptionId,
            'id_supplier',
            'ID 供应商',
            true
          );
    const phone = dto.phone === undefined ? undefined : this.normalizePhone(dto.phone);

    const updateData: Prisma.IdBusinessV2AccountUncheckedUpdateInput = {
      appleIdEncrypted:
        appleId === undefined ? undefined : this.fieldEncryptionService.encrypt(appleId)!,
      appleIdHash,
      appleIdMasked: appleId === undefined ? undefined : this.maskAppleId(appleId),
      passwordEncrypted:
        dto.password === undefined
          ? undefined
          : this.fieldEncryptionService.encrypt(this.normalizeNullableString(dto.password)),
      phoneEncrypted: phone === undefined ? undefined : this.fieldEncryptionService.encrypt(phone),
      phoneHash: phone === undefined ? undefined : this.fieldEncryptionService.hash(phone),
      phoneMasked: phone === undefined ? undefined : this.maskPhone(phone),
      phoneTail: phone === undefined ? undefined : (phone?.slice(-8) ?? null),
      securityInfoEncrypted:
        dto.securityInfo === undefined
          ? undefined
          : this.fieldEncryptionService.encrypt(this.normalizeNullableString(dto.securityInfo)),
      countryOptionId: country?.id,
      statusOptionId: status?.id,
      supplierOptionId: supplier === undefined ? undefined : (supplier?.id ?? null),
      purchaseCost:
        dto.purchaseCost === undefined
          ? undefined
          : this.normalizeMoney(dto.purchaseCost, 'ID 购买成本'),
      sortOrder: dto.sortOrder === undefined ? undefined : this.normalizeSortOrder(dto.sortOrder),
      recordStatus:
        dto.recordStatus === undefined
          ? undefined
          : (this.parseRecordStatus(dto.recordStatus, true) ?? undefined),
      remark: dto.remark === undefined ? undefined : this.normalizeNullableString(dto.remark),
      updatedByUserId: operator?.id
    };
    const adjustsBalance = dto.currentBalance !== undefined || dto.balanceCostAmount !== undefined;
    const account = adjustsBalance
      ? await this.updateWithBalanceAdjustment(existing.id, dto, updateData, operator)
      : await this.prisma.idBusinessV2Account.update({
          where: { id: existing.id },
          data: updateData,
          include: ACCOUNT_INCLUDE
        });

    const response = this.toResponse(account);
    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'id_business_v2_accounts',
      action: 'id_business_v2.account.update',
      objectType: 'id_business_v2_account',
      objectId: account.id,
      beforeData: this.toAuditJson(this.toResponse(existing)),
      afterData: this.toAuditJson(response),
      remark: `修改 V2 ID：${existing.appleIdMasked}`
    });

    return response;
  }

  async remove(id: string, operator?: AuthenticatedUser) {
    const existing = await this.findAccountOrThrow(id);
    await this.prisma.idBusinessV2Account.update({
      where: { id: existing.id },
      data: {
        deletedAt: new Date(),
        recordStatus: 'disabled',
        updatedByUserId: operator?.id
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'id_business_v2_accounts',
      action: 'id_business_v2.account.delete',
      objectType: 'id_business_v2_account',
      objectId: existing.id,
      beforeData: this.toAuditJson(this.toResponse(existing)),
      remark: `删除 V2 ID：${existing.appleIdMasked}`
    });

    return { deleted: true };
  }

  async revealSecret(
    id: string,
    dto: RevealIdBusinessV2AccountSecretDto,
    operator?: AuthenticatedUser,
    requestMeta?: AuditRequestMeta
  ) {
    const field = this.parseSecretField(dto.field);
    const config = SECRET_FIELDS[field];
    this.assertSecretPermission(config, operator);
    const reason = this.normalizeRevealReason(dto.reason);
    const account = await this.findAccountOrThrow(id);
    const value = this.getSecretValue(account, field);
    if (!value) {
      throw new NotFoundException(`${config.label}未填写`);
    }

    const approved = await verifySensitiveAccessApproval(this.prisma, {
      approvalId: dto.approvalId,
      requesterId: operator?.id,
      module: 'id_business_v2_account',
      fieldName: field,
      objectType: 'id_business_v2_account',
      objectId: account.id
    });

    await this.prisma.sensitiveAccessLog.create({
      data: {
        userId: operator?.id,
        module: 'id_business_v2_account',
        fieldName: field,
        objectType: 'id_business_v2_account',
        objectId: account.id,
        accessReason: reason,
        approved,
        ip: requestMeta?.ip ?? undefined,
        userAgent: requestMeta?.userAgent ?? undefined
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'id_business_v2_accounts',
      action: 'id_business_v2.account.secret.reveal',
      objectType: 'id_business_v2_account',
      objectId: account.id,
      afterData: this.toAuditJson({
        field,
        reason,
        approved
      }),
      ip: requestMeta?.ip ?? undefined,
      userAgent: requestMeta?.userAgent ?? undefined,
      remark: `查看 V2 ID 敏感字段：${config.label} / ${account.appleIdMasked}`
    });

    return {
      accountId: account.id,
      field,
      value,
      revealedAt: new Date().toISOString()
    };
  }

  private async updateWithBalanceAdjustment(
    accountId: string,
    dto: UpdateIdBusinessV2AccountDto,
    updateData: Prisma.IdBusinessV2AccountUncheckedUpdateInput,
    operator?: AuthenticatedUser
  ) {
    this.assertBalanceAdjustmentPermission(operator);
    const expected = this.balanceCalculator.normalizeSnapshot(
      this.requireBalanceSnapshotValue(dto.expectedCurrentBalance, '修改前余额'),
      this.requireBalanceSnapshotValue(dto.expectedBalanceCostAmount, '修改前人民币成本')
    );
    const target = this.balanceCalculator.normalizeSnapshot(
      dto.currentBalance ?? expected.currentBalance,
      dto.balanceCostAmount ?? expected.balanceCostAmount
    );
    const reason = this.normalizeBalanceAdjustmentReason(dto.balanceAdjustmentReason);
    const idempotencyKey = this.normalizeBalanceAdjustmentIdempotencyKey(
      dto.balanceAdjustmentIdempotencyKey
    );

    return this.prisma.$transaction(async (tx) => {
      const existingEntry = await tx.idBusinessV2BalanceLedger.findUnique({
        where: { idempotencyKey }
      });
      if (existingEntry) {
        this.assertBalanceAdjustmentReplay(existingEntry, {
          accountId,
          expectedBalance: expected.currentBalance,
          expectedCost: expected.balanceCostAmount,
          targetBalance: target.currentBalance,
          targetCost: target.balanceCostAmount,
          reason
        });
        const replayedAccount = await tx.idBusinessV2Account.findFirst({
          where: { id: accountId, deletedAt: null },
          include: ACCOUNT_INCLUDE
        });
        if (!replayedAccount) throw new NotFoundException('ID 资料不存在');
        return replayedAccount;
      }

      const locked = await this.lockAccountBalance(tx, accountId);
      if (
        !locked.currentBalance.equals(expected.currentBalance) ||
        !locked.balanceCostAmount.equals(expected.balanceCostAmount)
      ) {
        throw new ConflictException('ID 余额或人民币成本已发生变化，请刷新后重新修改');
      }

      const balanceDelta = target.currentBalance.minus(locked.currentBalance);
      const costDelta = target.balanceCostAmount.minus(locked.balanceCostAmount);
      if (balanceDelta.equals(0) && costDelta.equals(0)) {
        return tx.idBusinessV2Account.update({
          where: { id: accountId },
          data: updateData,
          include: ACCOUNT_INCLUDE
        });
      }

      const before = this.balanceCalculator.normalizeSnapshot(
        locked.currentBalance,
        locked.balanceCostAmount
      );
      await tx.idBusinessV2BalanceLedger.create({
        data: {
          accountId,
          giftCardId: null,
          orderId: null,
          entryType: 'manual_adjustment',
          direction: 'adjustment',
          balanceAmount: balanceDelta.abs(),
          costAmount: costDelta.abs(),
          balanceBefore: before.currentBalance,
          balanceAfter: target.currentBalance,
          costBefore: before.balanceCostAmount,
          costAfter: target.balanceCostAmount,
          averageCostBefore: before.averageCost,
          averageCostAfter: target.averageCost,
          reversalOfEntryId: null,
          idempotencyKey,
          remark: reason,
          createdByUserId: operator?.id
        }
      });

      return tx.idBusinessV2Account.update({
        where: { id: accountId },
        data: {
          ...updateData,
          currentBalance: target.currentBalance,
          balanceCostAmount: target.balanceCostAmount
        },
        include: ACCOUNT_INCLUDE
      });
    });
  }

  private async lockAccountBalance(tx: Prisma.TransactionClient, accountId: string) {
    const rows = await tx.$queryRaw<LockedAccountBalanceRow[]>(PrismaNamespace.sql`
      SELECT
        "id",
        "current_balance" AS "currentBalance",
        "balance_cost_amount" AS "balanceCostAmount"
      FROM "id_business_v2_accounts"
      WHERE
        "id" = CAST(${accountId} AS UUID)
        AND "deleted_at" IS NULL
      FOR UPDATE
    `);
    const account = rows[0];
    if (!account) throw new NotFoundException('ID 资料不存在');
    return account;
  }

  private assertBalanceAdjustmentReplay(
    entry: {
      accountId: string;
      entryType: string;
      balanceBefore: PrismaNamespace.Decimal;
      balanceAfter: PrismaNamespace.Decimal;
      costBefore: PrismaNamespace.Decimal;
      costAfter: PrismaNamespace.Decimal;
      remark: string | null;
    },
    expected: {
      accountId: string;
      expectedBalance: PrismaNamespace.Decimal;
      expectedCost: PrismaNamespace.Decimal;
      targetBalance: PrismaNamespace.Decimal;
      targetCost: PrismaNamespace.Decimal;
      reason: string;
    }
  ) {
    if (
      entry.accountId !== expected.accountId ||
      entry.entryType !== 'manual_adjustment' ||
      !entry.balanceBefore.equals(expected.expectedBalance) ||
      !entry.costBefore.equals(expected.expectedCost) ||
      !entry.balanceAfter.equals(expected.targetBalance) ||
      !entry.costAfter.equals(expected.targetCost) ||
      entry.remark !== expected.reason
    ) {
      throw new ConflictException('余额修正幂等键已被其他请求使用');
    }
  }

  private async findAccountOrThrow(id: string): Promise<AccountWithRelations> {
    const account = await this.prisma.idBusinessV2Account.findFirst({
      where: {
        id,
        deletedAt: null
      },
      include: ACCOUNT_INCLUDE
    });
    if (!account) {
      throw new NotFoundException('ID 资料不存在');
    }
    return account;
  }

  private async assertAppleIdAvailable(hash: string, excludedId?: string) {
    const existing = await this.prisma.idBusinessV2Account.findFirst({
      where: {
        appleIdHash: hash,
        id: excludedId ? { not: excludedId } : undefined
      },
      select: { id: true }
    });
    if (existing) {
      throw new ConflictException('该 Apple ID 已存在');
    }
  }

  private buildWhere(query: ListIdBusinessV2AccountsQuery): Prisma.IdBusinessV2AccountWhereInput {
    const keyword = this.normalizeNullableString(query.keyword);
    const normalizedAppleId = keyword ? this.normalizeAppleId(keyword, false) : null;
    const normalizedPhone = keyword ? this.normalizePhone(keyword) : null;

    return {
      deletedAt: null,
      countryOptionId: this.normalizeNullableString(query.countryOptionId) ?? undefined,
      statusOptionId: this.normalizeNullableString(query.statusOptionId) ?? undefined,
      supplierOptionId: this.normalizeNullableString(query.supplierOptionId) ?? undefined,
      recordStatus: this.parseRecordStatus(query.recordStatus, false) ?? undefined,
      OR: keyword
        ? [
            { appleIdMasked: { contains: keyword, mode: 'insensitive' } },
            { appleIdHash: this.fieldEncryptionService.hash(normalizedAppleId) ?? undefined },
            {
              phoneTail: {
                contains: normalizedPhone?.slice(-8) ?? keyword,
                mode: 'insensitive'
              }
            },
            { phoneHash: this.fieldEncryptionService.hash(normalizedPhone) ?? undefined },
            {
              supplierOption: {
                name: {
                  contains: keyword,
                  mode: 'insensitive'
                }
              }
            }
          ]
        : undefined
    };
  }

  private buildOrderBy(query: ListIdBusinessV2AccountsQuery) {
    const field = ACCOUNT_SORT_FIELDS[query.sortBy ?? 'sortOrder'] ?? 'sortOrder';
    const direction = query.sortOrder === 'desc' ? 'desc' : 'asc';
    return [
      { [field]: direction },
      { updatedAt: 'desc' }
    ] as Prisma.IdBusinessV2AccountOrderByWithRelationInput[];
  }

  private normalizeImportRowNumber(value: unknown, index: number) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 2 ? parsed : index + 2;
  }

  private getImportErrorMessage(error: unknown) {
    const message = error instanceof Error ? error.message.trim() : '导入失败';
    return (message || '导入失败').slice(0, 300);
  }

  private parseRecordStatus(value: unknown, required: boolean): IdBusinessV2RecordStatus | null {
    if (value === undefined || value === null || value === '') {
      if (required) throw new BadRequestException('资料状态不能为空');
      return null;
    }
    if (value !== 'active' && value !== 'disabled') {
      throw new BadRequestException('资料状态无效');
    }
    return value;
  }

  private parseSecretField(value: unknown): IdBusinessV2AccountSecretField {
    if (
      value === 'appleId' ||
      value === 'password' ||
      value === 'phone' ||
      value === 'securityInfo'
    ) {
      return value;
    }
    throw new BadRequestException('敏感字段类型无效');
  }

  private assertSecretPermission(config: SecretFieldConfig, operator?: AuthenticatedUser) {
    if (
      operator &&
      (operator.roles.includes('admin') || operator.permissions.includes(config.permission))
    ) {
      return;
    }
    throw new ForbiddenException(`无权查看${config.label}`);
  }

  private assertBalanceAdjustmentPermission(operator?: AuthenticatedUser) {
    if (
      operator &&
      (operator.roles.includes('admin') || operator.permissions.includes('apple.balance.adjust'))
    ) {
      return;
    }
    throw new ForbiddenException('无权录入或修改 ID 余额和人民币成本');
  }

  private getSecretValue(account: IdBusinessV2Account, field: IdBusinessV2AccountSecretField) {
    if (field === 'appleId') {
      return this.fieldEncryptionService.decrypt(account.appleIdEncrypted);
    }
    if (field === 'password') {
      return this.fieldEncryptionService.decrypt(account.passwordEncrypted);
    }
    if (field === 'phone') {
      return this.fieldEncryptionService.decrypt(account.phoneEncrypted);
    }
    return this.fieldEncryptionService.decrypt(account.securityInfoEncrypted);
  }

  private normalizeAppleId(value: unknown, required: boolean) {
    const normalized = this.normalizeNullableString(value)?.toLocaleLowerCase('en-US') ?? null;
    if (!normalized && required) {
      throw new BadRequestException('Apple ID 账号不能为空');
    }
    if (normalized && normalized.length > 255) {
      throw new BadRequestException('Apple ID 账号过长');
    }
    return normalized;
  }

  private normalizePhone(value: unknown) {
    const phone = this.normalizeNullableString(value);
    if (!phone) return null;
    const normalized = phone.replace(/[\s()-]/g, '');
    if (normalized.length > 40) {
      throw new BadRequestException('手机号码过长');
    }
    return normalized;
  }

  private normalizeNullableString(value: unknown) {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') {
      throw new BadRequestException('字段格式无效');
    }
    return value.trim() || null;
  }

  private normalizeMoney(value: unknown, label: string) {
    const raw = value === undefined || value === null || value === '' ? '0' : String(value);
    try {
      const decimal = new PrismaNamespace.Decimal(raw);
      if (decimal.isNegative()) {
        throw new BadRequestException(`${label}不能为负数`);
      }
      return decimal.toDecimalPlaces(4).toString();
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException(`${label}格式无效`);
    }
  }

  private normalizeSortOrder(value: unknown) {
    if (value === undefined || value === null || value === '') return 0;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 99999) {
      throw new BadRequestException('排序必须是 0 到 99999 的整数');
    }
    return parsed;
  }

  private requireBalanceSnapshotValue(value: unknown, label: string) {
    if (value === undefined || value === null || value === '') {
      throw new BadRequestException(`${label}不能为空`);
    }
    return value as PrismaNamespace.Decimal.Value;
  }

  private normalizeBalanceAdjustmentReason(value: unknown) {
    const reason = this.normalizeNullableString(value);
    if (!reason || reason.length < 2) {
      throw new BadRequestException('余额修正原因至少需要 2 个字');
    }
    if (reason.length > 200) {
      throw new BadRequestException('余额修正原因不能超过 200 个字');
    }
    return reason;
  }

  private normalizeBalanceAdjustmentIdempotencyKey(value: unknown) {
    const key = this.normalizeNullableString(value);
    if (!key || !/^[A-Za-z0-9._:-]{8,100}$/.test(key)) {
      throw new BadRequestException('余额修正幂等键格式无效');
    }
    return key;
  }

  private normalizeRevealReason(value: unknown) {
    const reason = this.normalizeNullableString(value);
    if (!reason) throw new BadRequestException('查看原因不能为空');
    if (reason.length > 200) throw new BadRequestException('查看原因过长');
    return reason;
  }

  private maskAppleId(value: string) {
    const [name, domain] = value.split('@');
    if (!domain) {
      return `${value.slice(0, 2)}***${value.slice(-2)}`;
    }
    return `${name.slice(0, 2)}${'*'.repeat(Math.max(3, name.length - 2))}@${domain}`;
  }

  private maskPhone(value: string | null) {
    if (!value) return null;
    if (value.length <= 4) return '****';
    return `${value.slice(0, 3)}****${value.slice(-4)}`;
  }

  private toResponse(account: AccountWithRelations) {
    return {
      id: account.id,
      appleIdMasked: account.appleIdMasked,
      hasPassword: Boolean(account.passwordEncrypted),
      hasPhone: Boolean(account.phoneEncrypted),
      maskedPhone: account.phoneMasked,
      phoneTail: account.phoneTail,
      hasSecurityInfo: Boolean(account.securityInfoEncrypted),
      countryOptionId: account.countryOptionId,
      country: account.countryOption,
      statusOptionId: account.statusOptionId,
      status: account.statusOption,
      supplierOptionId: account.supplierOptionId,
      supplier: account.supplierOption,
      currentBalance: account.currentBalance.toString(),
      balanceCostAmount: account.balanceCostAmount.toString(),
      purchaseCost: account.purchaseCost.toString(),
      sortOrder: account.sortOrder,
      recordStatus: account.recordStatus,
      remark: account.remark,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt
    };
  }

  private toAuditJson(value: unknown) {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }
}
