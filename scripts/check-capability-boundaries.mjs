import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const rootDir = process.cwd();
const fullReadinessHistoryStorageKey = 'apple-business:last-full-automation-readiness-result';

const checks = [
  {
    name: 'capability-matrix-doc-exists',
    file: 'docs/FEATURE_CAPABILITY_MATRIX.md',
    includes: [
      '真实能力边界矩阵',
      '系统快照',
      '流程外壳',
      '人工标记',
      'deliveryMode=auto',
      '安全中心',
      '维护模式拦截',
      '系统公告展示',
      '功能开关配置库',
      '菜单/主题配置库'
    ]
  },
  {
    name: 'v2-gift-card-credit-service-is-manual-json-only',
    file: 'apps/api/src/id-business-v2/gift-cards/id-business-v2-gift-card-credit.service.ts',
    includes: [
      'async confirmCredit(',
      'fieldEncryptionService.encrypt(code)',
      'fieldEncryptionService.hash(code)',
      'sourceAttachmentId: null',
      'this.prisma.$transaction',
      'idBusinessV2BalanceLedger.create'
    ],
    excludes: [
      'IdBusinessV2GiftCardImageUpload',
      'validateIdBusinessV2GiftCardImage',
      'attachment.create',
      'acceptedSourceImage'
    ]
  },
  {
    name: 'v2-gift-card-module-registers-only-manual-ledger-services',
    file: 'apps/api/src/id-business-v2/gift-cards/id-business-v2-gift-cards.module.ts',
    includes: [
      "import { AuditLogsModule } from '../../audit-logs/audit-logs.module'",
      "import { IdBusinessV2OptionsModule } from '../options/public-api'",
      'IdBusinessV2GiftCardCreditService',
      'IdBusinessV2GiftCardRecordsService',
      'IdBusinessV2GiftCardReversalService'
    ],
    excludes: ['Ocr', 'OCR', 'Tesseract']
  },
  {
    name: 'v2-gift-card-credit-ui-requires-manual-confirmation',
    file: 'apps/admin/src/v2/features/topups/V2TopupWorkbenchView.vue',
    includes: [
      'openCreditDrawer(row)',
      '请手工核对卡号、面值、汇率和供应商',
      'placeholder="手工输入礼品卡号"',
      'confirm-text="确认入账"',
      ':confirm-disabled="!page.canConfirmCredit"',
      '<V2ConfirmDialog',
      'openCreditConfirmation',
      'idBusinessV2BalancesApi.confirmGiftCardCredit'
    ],
    excludes: ['OCR', 'ocr', 'el-upload', 'recognizeGiftCard']
  },
  {
    name: 'v2-gift-card-credit-actions-require-topup-permission',
    file: 'apps/api/src/id-business-v2/gift-cards/id-business-v2-gift-cards.controller.ts',
    includes: ["@RequirePermissions('apple.balance.topup')", "@Post(':accountId/credits')"],
    excludes: ["@Post(':accountId/ocr-candidates')", 'FileInterceptor', 'UploadedFile']
  },
  {
    name: 'v2-gift-card-credit-is-transactional-idempotent-and-encrypted',
    file: 'apps/api/src/id-business-v2/gift-cards/id-business-v2-gift-card-credit.service.ts',
    includes: [
      'this.prisma.$transaction',
      'FOR UPDATE',
      'fieldEncryptionService.encrypt(code)',
      'fieldEncryptionService.hash(code)',
      'idBusinessV2GiftCard.create',
      'idBusinessV2BalanceLedger.create',
      'idBusinessV2Account.update',
      'auditLog.create',
      'idempotencyKey',
      'codeMasked'
    ]
  },
  {
    name: 'v2-gift-card-reversal-requires-balance-adjust-permission',
    file: 'apps/api/src/id-business-v2/gift-cards/id-business-v2-gift-cards.controller.ts',
    includes: [
      "@Get(':accountId/reversible')",
      "@RequirePermissions('apple.balance.view')",
      "@Post(':giftCardId/reversals')",
      "@RequirePermissions('apple.balance.adjust')",
      'giftCardReversalService.reverse'
    ]
  },
  {
    name: 'v2-gift-card-reversal-is-transactional-idempotent-and-audited',
    file: 'apps/api/src/id-business-v2/gift-cards/id-business-v2-gift-card-reversal.service.ts',
    includes: [
      'this.prisma.$transaction',
      'FOR UPDATE',
      'calculateConsumption',
      'reversalOfEntryId',
      'idBusinessV2BalanceLedger.create',
      'idBusinessV2GiftCard.update',
      'idBusinessV2Account.update',
      'auditLog.create',
      'idempotencyKey'
    ]
  },
  {
    name: 'v2-gift-card-reversal-ui-requires-reason-and-confirmation',
    file: 'apps/admin/src/v2/features/topups/V2TopupWorkbenchView.vue',
    includes: [
      'title="处理可标记被赎回或撤回的礼品卡"',
      'openReversalDrawer(row)',
      'openReversalConfirmation',
      ':confirm-disabled="page.reversalReason.trim().length < 2"',
      'idBusinessV2BalancesApi.reverseGiftCard',
      'reversalIdempotencyKey'
    ]
  },
  {
    name: 'v2-gift-card-records-return-masked-data-and-immutable-ledger-snapshots',
    file: 'apps/api/src/id-business-v2/gift-cards/id-business-v2-gift-card-records.service.ts',
    includes: [
      'listGiftCards',
      'listBalanceLedger',
      'codeMasked: item.codeMasked',
      'balanceBefore: item.balanceBefore.toString()',
      'reversalOf: item.reversalOfEntry',
      'reversedBy: item.reversedByEntry'
    ],
    excludes: ['codeEncrypted:', 'codeHash:', 'idempotencyKey:']
  },
  {
    name: 'v2-gift-card-metadata-update-cannot-change-financial-fields',
    file: 'apps/api/src/id-business-v2/gift-cards/id-business-v2-gift-card-records.service.ts',
    includes: [
      'updateMetadata',
      'dto.supplierOptionId === undefined && dto.remark === undefined',
      'supplierOptionId: supplier === undefined ? undefined : (supplier?.id ?? null)',
      'remark,',
      'financialFieldsChanged: false',
      'auditLog.create'
    ],
    excludes: [
      'faceValue: dto.',
      'exchangeRate: dto.',
      'costAmount: dto.',
      'status: dto.',
      'idBusinessV2BalanceLedger.update',
      'idBusinessV2BalanceLedger.delete'
    ]
  },
  {
    name: 'v2-gift-card-records-api-and-ui-use-real-query-and-reversal-paths',
    file: 'apps/admin/src/v2/features/topup-records/V2TopupRecordsView.vue',
    includes: [
      '完整加卡和余额流水均按该 ID 筛选',
      'idBusinessV2BalancesApi.listGiftCardRecords',
      'idBusinessV2BalancesApi.listBalanceLedger',
      'idBusinessV2BalancesApi.updateGiftCardMetadata',
      'idBusinessV2BalancesApi.reverseGiftCard',
      ':confirm-disabled="reversalReason.trim().length < 2"',
      '系统会新增一笔反向流水并保留原始入账'
    ],
    excludes: ['模拟数据', 'mockData', '假成功']
  },
  {
    name: 'v2-gift-card-records-page-is-routed-as-ready',
    file: 'apps/admin/src/v2/features/topup-records/manifest.ts',
    includes: [
      "import('./V2TopupRecordsView.vue')",
      "key: 'topup-records'",
      "permission: 'apple.balance.view'"
    ]
  },
  {
    name: 'v2-order-schema-is-isolated-decimal-encrypted-and-idempotent',
    file: 'apps/api/prisma/schema.prisma',
    includes: [
      'model IdBusinessV2Order {',
      'model IdBusinessV2AccountLock {',
      'model IdBusinessV2Activation {',
      'websiteAccountEncrypted',
      'receivedAmount             Decimal',
      'platformFeeAmount          Decimal',
      'balanceCostAmount          Decimal',
      'refundCostAmount           Decimal?',
      'profitAmount               Decimal?',
      'idempotencyKey             String',
      'order_consumption',
      'order_consumption_reversal'
    ]
  },
  {
    name: 'v2-order-ledger-enum-values-commit-before-use',
    file: 'apps/api/prisma/migrations/20260726105000_id_business_v2_order_ledger_types/migration.sql',
    includes: [
      'ALTER TYPE "IdBusinessV2BalanceLedgerEntryType"',
      "ADD VALUE 'order_consumption'",
      "ADD VALUE 'order_consumption_reversal'"
    ]
  },
  {
    name: 'v2-order-migration-enforces-refund-lock-and-ledger-evidence',
    file: 'apps/api/prisma/migrations/20260726110000_id_business_v2_orders_locks_activations/migration.sql',
    includes: [
      'id_business_v2_orders_refund_evidence_check',
      'id_business_v2_orders_completed_evidence_check',
      'id_business_v2_account_locks_active_global_key',
      'id_business_v2_account_locks_active_service_key',
      'id_business_v2_account_locks_active_order_key',
      'id_business_v2_account_locks_lifecycle_check',
      'id_business_v2_balance_ledger_business_reference_check',
      'id_business_v2_activations_order_id_key'
    ],
    excludes: [
      'REFERENCES "apple_orders"',
      'REFERENCES "apple_account_locks"',
      'REFERENCES "service_activations"'
    ]
  },
  {
    name: 'v2-order-management-read-api-remains-permission-guarded',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-orders.controller.ts',
    includes: [
      "@Controller('id-business-v2/orders')",
      '@Get()',
      "@Get(':id')",
      "@RequirePermissions('apple.order.view')"
    ]
  },
  {
    name: 'v2-order-management-response-is-real-paginated-and-masked',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-orders.service.ts',
    includes: [
      'this.prisma.idBusinessV2Order.findMany',
      'this.prisma.idBusinessV2Order.count',
      'this.prisma.idBusinessV2Order.findFirst',
      'websiteAccountHash',
      'maskedWebsiteAccount: order.websiteAccountMasked',
      'hasWebsiteAccount: Boolean(order.websiteAccountEncrypted)',
      'receivedAmount: order.receivedAmount.toString()',
      'profitAmount: order.profitAmount?.toString() ?? null',
      'deletedAt: null'
    ],
    excludes: [
      'websiteAccountEncrypted: order.websiteAccountEncrypted',
      'websiteAccountHash: order.websiteAccountHash',
      'idempotencyKey: order.idempotencyKey',
      'this.prisma.appleOrder'
    ]
  },
  {
    name: 'v2-order-management-page-uses-real-order-api',
    file: 'apps/admin/src/v2/features/orders/V2OrdersView.vue',
    includes: [
      'idBusinessV2OrdersApi.list',
      'idBusinessV2OrdersApi.get',
      'idBusinessV2OrdersApi.update',
      'idBusinessV2OrdersApi.refund',
      'idBusinessV2OrdersApi.cancel',
      'idBusinessV2OrdersApi.remove',
      'idBusinessV2OrdersApi.bootstrap',
      'V2AsyncRegion',
      '订单详情',
      'maskedWebsiteAccount',
      'handleSortChange',
      'el-pagination'
    ],
    excludes: ['模拟数据', 'mockData', '人工标记成功']
  },
  {
    name: 'v2-order-management-page-is-routed-as-ready',
    file: 'apps/admin/src/v2/features/orders/manifest.ts',
    includes: ["import('./V2OrdersView.vue')", "key: 'orders'", "permission: 'apple.order.view'"]
  },
  {
    name: 'v2-order-matching-api-is-readonly-and-create-permission-guarded',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-orders.controller.ts',
    includes: [
      "@Get('matching-candidates')",
      "@RequirePermissions('apple.order.create')",
      'this.orderMatchingService.findCandidates'
    ],
    excludes: ['orderMatchingService.createOrder', 'orderMatchingService.lockAccount']
  },
  {
    name: 'v2-order-matching-enforces-country-normal-balance-and-active-locks',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-matching.service.ts',
    includes: [
      "type: 'service'",
      "type: 'business_category'",
      "type: 'country'",
      'countryOptionId: context.country.id',
      "code: 'normal'",
      'gte: requiredBalance',
      "lockScope: 'global'",
      "lockScope: 'by_service'",
      'expiresAt:',
      'this.prisma.idBusinessV2Account.findMany',
      'this.prisma.idBusinessV2Account.count',
      'selectedCandidateId'
    ],
    excludes: [
      'this.prisma.appleAccount',
      'idBusinessV2Order.create',
      'idBusinessV2AccountLock.create',
      'idBusinessV2BalanceLedger.create',
      'idBusinessV2Account.update'
    ]
  },
  {
    name: 'v2-order-matching-tests-use-country-uuid-and-hide-secrets',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-matching.service.spec.ts',
    includes: [
      'does not perform a second name-based country mapping query',
      'does not expose encrypted account fields, hashes, passwords, or lock tokens',
      'filters normal active accounts by country UUID, balance, global locks, and same-service locks',
      'selectedCandidateId'
    ]
  },
  {
    name: 'v2-order-locking-uses-database-row-locks-and-stale-lock-lifecycle',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-lock.service.ts',
    includes: [
      'reserveAccountForOrderInTransaction',
      'SELECT',
      'FROM "id_business_v2_orders"',
      'FOR UPDATE',
      'FOR UPDATE OF account',
      'expireStaleLocks',
      "status: 'expired'",
      "action: 'id_business_v2.order_lock.expired'",
      "action: 'id_business_v2.order_lock.create'",
      'action: `id_business_v2.order_lock.${status}`',
      "error as { code?: unknown }).code === 'P2002'"
    ],
    excludes: [
      'this.prisma.appleAccountLock',
      'this.prisma.appleOrder',
      'lockToken: lock.lockToken'
    ]
  },
  {
    name: 'v2-order-consumption-guard-is-row-locked-and-idempotent',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-lock.service.ts',
    includes: [
      'prepareOrderConsumptionInTransaction',
      'orderId_entryType',
      "entryType: 'order_consumption'",
      'existingEntry.idempotencyKey !== idempotencyKey',
      '订单余额已经扣减，不能使用新的请求重复扣款',
      '订单没有有效的 ID 锁，不能扣减余额',
      'CONSUMABLE_ORDER_STATUSES.has(order.status)'
    ],
    excludes: [
      'idBusinessV2BalanceLedger.create',
      'idBusinessV2Account.update({',
      "status: 'completed'"
    ]
  },
  {
    name: 'v2-order-locking-tests-concurrency-idempotency-and-no-token-response',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-lock.service.spec.ts',
    includes: [
      'locks the order and account rows, expires stale locks, and creates an audited database lock',
      'maps a database unique-index race to an explicit concurrency conflict',
      'returns the original consumption for a matching idempotent replay',
      'rejects a second consumption request with a different idempotency key',
      "expect(JSON.stringify(result)).not.toContain('secret-lock-token')"
    ]
  },
  {
    name: 'v2-order-entry-api-is-permission-guarded-and-transactional',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-orders.controller.ts',
    includes: [
      "@Get('entry-options')",
      '@Post()',
      "@RequirePermissions('apple.order.create')",
      'this.orderEntryService.getEntryOptions',
      'this.orderEntryService.create'
    ]
  },
  {
    name: 'v2-order-entry-creates-pending-order-and-lock-without-fake-completion',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-entry.service.ts',
    includes: [
      'this.prisma.$transaction',
      'idBusinessV2Order.create',
      'reserveAccountForOrderInTransaction',
      "status: 'pending'",
      'calculatePlatformFee',
      'fieldEncryptionService.encrypt(input.websiteAccount)',
      'hash(websiteAccount)',
      "action: 'id_business_v2.order.create_pending'",
      "nextStep: 'waiting_balance_consumption'",
      "error as { code?: unknown }).code === 'P2002'"
    ],
    excludes: [
      'idBusinessV2BalanceLedger.create',
      'idBusinessV2Account.update({',
      'idBusinessV2Activation.create',
      "status: 'completed'"
    ]
  },
  {
    name: 'v2-order-entry-tests-fees-rollback-idempotency-and-no-secret-evidence',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-entry.service.spec.ts',
    includes: [
      'creates a pending order and a real ID lock in one transaction with server-calculated fees',
      'returns the original order for an exact idempotent replay without writing again',
      'propagates a lock conflict so the surrounding order transaction rolls back',
      'maps a concurrent idempotency unique race to the committed original order',
      "expect(JSON.stringify(auditPayload)).not.toContain('customer@example.com')",
      "expect(JSON.stringify(result)).not.toContain('must-not-leak')"
    ]
  },
  {
    name: 'v2-order-entry-page-runs-real-consumption-and-preserves-failed-retry',
    file: 'apps/admin/src/v2/features/order-entry/V2OrderEntryView.vue',
    includes: [
      'idBusinessV2OrdersApi.getEntryOptions',
      'idBusinessV2OrdersApi.findMatchingCandidates',
      'idBusinessV2OrdersApi.create',
      'idBusinessV2OrdersApi.consumeBalance',
      '创建并扣减余额',
      '订单已创建，但余额尚未扣减',
      '重新扣减',
      "lockScope: 'by_service'"
    ],
    excludes: ['订单开通成功']
  },
  {
    name: 'v2-order-consumption-api-is-create-permission-guarded',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-orders.controller.ts',
    includes: [
      "@Post(':id/consume-balance')",
      "@RequirePermissions('apple.order.create')",
      'this.orderConsumptionService.consume'
    ]
  },
  {
    name: 'v2-order-consumption-is-atomic-idempotent-and-does-not-fake-completion',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-consumption.service.ts',
    includes: [
      'this.prisma.$transaction',
      'prepareOrderConsumptionInTransaction',
      'balanceCalculator.calculateConsumption',
      'idBusinessV2BalanceLedger.create',
      "entryType: 'order_consumption'",
      'idBusinessV2Account.update',
      'idBusinessV2Order.update',
      "status: 'processing'",
      '.minus(movement.costAmount)',
      "action: 'id_business_v2.order.consume_balance'",
      'nextStep: this.resolveNextStep(order.status)'
    ],
    excludes: [
      'idBusinessV2Activation.create',
      'this.prisma.appleOrder',
      'this.prisma.appleAccount',
      "status: 'completed'"
    ]
  },
  {
    name: 'v2-order-consumption-tests-real-financials-replay-and-failure-boundaries',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-consumption.service.spec.ts',
    includes: [
      'atomically deducts balance, writes an immutable ledger, and calculates server-side profit',
      'stores ID purchase cost as an asset snapshot without charging it again',
      'returns the original evidence for an exact replay without writing balances again',
      'propagates balance validation errors before any ledger or order write',
      'rejects a profit outside Decimal(18,4)',
      "expect(JSON.stringify(result)).not.toContain('consume-request-1')"
    ]
  },
  {
    name: 'v2-stage6-acceptance-uses-real-http-db-evidence-and-cleans-up',
    file: 'scripts/acceptance-v2-stage6.mjs',
    includes: [
      'assertLocalAcceptanceDatabase',
      'unauthorized.response.status === 401',
      "entryType: 'order_consumption'",
      'storedAccount.currentBalance',
      'storedOrder.profitAmount',
      'replay.idempotentReplay === true',
      'duplicateDebit.response.status === 409',
      'auditWithoutSecrets: true',
      'removeAcceptanceData()'
    ]
  },
  {
    name: 'v2-order-management-only-offers-real-consumption-for-pending-orders',
    file: 'apps/admin/src/v2/features/orders/V2OrdersView.vue',
    includes: [
      'row.operations.canConsume',
      'idBusinessV2OrdersApi.consumeBalance',
      '确认扣减',
      '余额已真实扣减，利润已计算',
      "hasUserPermission(authStore.user, 'apple.order.create')"
    ],
    excludes: ['标记已扣款', '人工标记成功']
  },
  {
    name: 'v2-order-lifecycle-api-is-permission-and-state-guarded',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-orders.controller.ts',
    includes: [
      "@Patch(':id')",
      "@Post(':id/refund')",
      "@Post(':id/cancel')",
      "@Delete(':id')",
      "@RequirePermissions('apple.order.update')",
      "@RequirePermissions('apple.order.delete')",
      'this.orderLifecycleService.update',
      'this.orderLifecycleService.refund',
      'this.orderLifecycleService.cancel',
      'this.orderLifecycleService.remove'
    ]
  },
  {
    name: 'v2-order-lifecycle-is-transactional-reversible-audited-and-soft-delete-only',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-lifecycle.service.ts',
    includes: [
      'this.prisma.$transaction',
      'FOR UPDATE',
      'expectedUpdatedAt',
      'calculateReversalCredit',
      "entryType: 'order_consumption_reversal'",
      'reversalOfEntryId: consumption.id',
      "status: 'refunded'",
      "status: 'cancelled'",
      'deletedAt,',
      'writeLifecycleAudit',
      'releaseOrderLockInTransaction'
    ],
    excludes: [
      'idBusinessV2BalanceLedger.update',
      'idBusinessV2BalanceLedger.delete',
      'idBusinessV2Order.delete'
    ]
  },
  {
    name: 'v2-order-lifecycle-tests-exact-reversal-state-conflicts-and-no-secret-audit',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-lifecycle.service.spec.ts',
    includes: [
      'updates a pending order, recalculates fees, and atomically recreates its lock',
      'rejects a stale update before any write',
      'cancels a pending order by releasing its lock without inventing a balance reversal',
      'cancels a consumed order by restoring the exact original balance and cost',
      'does not cancel an order that already has an activation',
      'refunds a completed order without restoring Apple balance by default',
      'restores balance for an explicit pre-activation refund and rejects it after activation',
      'soft deletes only terminal orders and preserves financial records',
      'never writes website plaintext or lifecycle idempotency keys into audit data'
    ]
  },
  {
    name: 'v2-order-lifecycle-ui-uses-server-operations-real-apis-and-explicit-balance-boundary',
    file: 'apps/admin/src/v2/features/orders/V2OrdersView.vue',
    includes: [
      'order.operations.canEdit',
      'order.operations.canRefund',
      'order.operations.canCancel',
      'order.operations.canDelete',
      'idBusinessV2OrdersApi.update',
      'idBusinessV2OrdersApi.refund',
      'idBusinessV2OrdersApi.cancel',
      'idBusinessV2OrdersApi.remove',
      '该操作会真实增加 ID 余额并写入原消费的反向流水',
      '订单已软删除，账务证据已保留',
      "hasUserPermission(authStore.user, 'apple.order.update')",
      "hasUserPermission(authStore.user, 'apple.order.delete')"
    ],
    excludes: ['标记退款成功', '标记已取消', '物理删除']
  },
  {
    name: 'v2-stage7-acceptance-verifies-real-http-db-lifecycle-and-cleans-up',
    file: 'scripts/acceptance-v2-stage7.mjs',
    includes: [
      'assertLocalAcceptanceDatabase',
      'unauthorized.response.status === 401',
      'pendingUpdateRecreatedLock: true',
      'consumedCoreEditRejected: true',
      'refundDidNotFakeBalanceRestoration: true',
      'softDeletePreservedLedger: true',
      'cancellationRestoredExactOriginalMovement: true',
      'changedCancel.response.status === 409',
      'lifecycleAuditsContainNoSecrets: true',
      'await cleanup()'
    ]
  },
  {
    name: 'v2-order-completion-api-is-update-permission-guarded',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-orders.controller.ts',
    includes: [
      "@Post(':id/complete')",
      "@RequirePermissions('apple.order.update')",
      'this.orderCompletionService.complete'
    ]
  },
  {
    name: 'v2-order-completion-requires-ledger-and-creates-activation-atomically',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-completion.service.ts',
    includes: [
      'this.prisma.$transaction',
      'FOR UPDATE',
      "'order_consumption'",
      "'order_consumption_reversal'",
      'assertCompletionEvidence',
      'idBusinessV2Activation.create',
      "status: 'completed'",
      "action: 'id_business_v2.order.complete'",
      'idempotentReplay: true'
    ],
    excludes: ['this.prisma.appleOrder', 'this.prisma.serviceActivation']
  },
  {
    name: 'v2-activation-read-api-is-permission-guarded-and-server-computed',
    file: 'apps/api/src/id-business-v2/activations/id-business-v2-activations.service.ts',
    includes: [
      'this.prisma.idBusinessV2Activation.findMany',
      'this.prisma.idBusinessV2Activation.count',
      'maskedWebsiteAccount: activation.order.websiteAccountMasked',
      'appleIdMasked: true',
      'activationStatusService.resolve',
      'ID_BUSINESS_V2_DUE_STATUS_CODES',
      'activationStatusService.buildWhere'
    ],
    excludes: [
      'websiteAccountEncrypted',
      'websiteAccountHash',
      'idBusinessV2Activation.create',
      'idBusinessV2Activation.update'
    ]
  },
  {
    name: 'v2-renewal-due-status-is-server-computed-and-non-overlapping',
    file: 'apps/api/src/id-business-v2/activations/id-business-v2-activation-status.service.ts',
    includes: [
      'ID_BUSINESS_V2_DUE_STATUS_CODES',
      "'due_within_1_hour'",
      "'due_within_23_hours'",
      "'due_within_7_days'",
      'remainingMs <= HOUR_MS',
      'remainingMs <= 23 * HOUR_MS',
      'remainingMs <= 7 * DAY_MS',
      'getFilterWindow',
      'after: oneHourBoundary',
      'atOrBefore: twentyThreeHourBoundary',
      'after: twentyThreeHourBoundary',
      'atOrBefore: sevenDayBoundary',
      'buildWhere',
      'buildRenewalWorkbenchWhere'
    ]
  },
  {
    name: 'v2-renewal-workbench-read-api-remains-permission-guarded-and-server-computed',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewals.controller.ts',
    includes: [
      "@Controller('id-business-v2/renewals')",
      "@RequirePermissions('apple.renewal_task.view')",
      "@Get('workbench')",
      "@Get('workbench/filter-options')",
      'this.renewalsService.listWorkbench',
      'this.renewalsService.listFilterOptions'
    ]
  },
  {
    name: 'v2-renewal-workbench-reads-real-masked-v2-data-without-write-actions',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewals.service.ts',
    includes: [
      'this.prisma.idBusinessV2Activation.findMany',
      'this.prisma.idBusinessV2Activation.count',
      'this.activationStatusService.buildRenewalWorkbenchWhere',
      'this.activationStatusService.buildWhere',
      'this.activationStatusService.resolve',
      'websiteAccountMasked: true',
      'appleIdMasked: true',
      'currentBalance: item.account.currentBalance.toString()',
      'getPagination(query)',
      'parseDateRange'
    ],
    excludes: [
      'websiteAccountEncrypted',
      'websiteAccountHash',
      'appleIdEncrypted',
      'passwordEncrypted',
      'idBusinessV2Activation.create',
      'idBusinessV2Activation.update',
      'idBusinessV2Activation.delete',
      'this.prisma.appleRenewalTask',
      'this.prisma.serviceActivation'
    ]
  },
  {
    name: 'v2-renewal-workbench-page-uses-real-api-and-manual-entry',
    file: 'apps/admin/src/v2/features/renewals/V2RenewalsView.vue',
    includes: [
      'idBusinessV2RenewalsApi.listWorkbench',
      'idBusinessV2RenewalsApi.bootstrapWorkbench',
      'idBusinessV2RenewalsApi.listManualRenewalOptions',
      '录入续费订单',
      'handleFilterChange',
      'handleSortChange',
      'el-pagination',
      'V2AsyncRegion'
    ],
    excludes: ['模拟数据', 'mockData', '人工标记成功', 'Apple Worker 运行状态', '一次性验证码']
  },
  {
    name: 'v2-renewal-workbench-page-is-routed-ready-and-permission-guarded',
    file: 'apps/admin/src/v2/features/renewals/manifest.ts',
    includes: [
      "import('./V2RenewalsView.vue')",
      "key: 'renewal-workbench'",
      "permission: 'apple.renewal_task.view'"
    ]
  },
  {
    name: 'v2-renewal-workbench-module-requires-view-permission',
    file: 'apps/admin/src/v2/features/renewals/manifest.ts',
    includes: [
      "key: 'renewal-workbench'",
      "route: '/v2/workbench/renewals'",
      "permission: 'apple.renewal_task.view'"
    ]
  },
  {
    name: 'v2-stage2602-acceptance-verifies-real-workflow-and-cleans-up',
    file: 'scripts/acceptance-v2-stage2602.mjs',
    includes: [
      'assertLocalAcceptanceDatabase',
      'unauthorized.response.status === 401',
      'realActivationAppearsInDefaultWorkbench: true',
      'currentDecimalBalanceReturned: true',
      'serverDueStatusReturned: true',
      'dueWindowsDoNotOverlap: true',
      'filterOptionsUseActionableRecords: true',
      'responsesContainNoSecrets: true',
      'await cleanup()'
    ]
  },
  {
    name: 'v2-manual-renewal-api-requires-renewal-and-order-permissions',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewals.controller.ts',
    includes: [
      "@Get('workbench/manual-renewal-options')",
      "@Post(':activationId/manual-renewals')",
      "@RequirePermissions('apple.renewal_task.view', 'apple.renewal_task.update', 'apple.order.create')",
      'this.manualRenewalService.create(activationId, dto, operator)'
    ]
  },
  {
    name: 'v2-renewal-topup-reuses-real-ledger-transaction-and-keeps-apple-boundary',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewal-topup.service.ts',
    includes: [
      'this.activationStatusService.buildRenewalWorkbenchWhere(evaluatedAt)',
      'this.giftCardCreditService.confirmCredit',
      "source: 'renewal_workbench'",
      'systemLedgerCredited: true',
      'appleOfficialTopupExecuted: false',
      'appleWorkerRequired: true'
    ],
    excludes: [
      'idBusinessV2Account.update',
      'idBusinessV2BalanceLedger.create',
      'idBusinessV2GiftCard.create',
      'this.prisma.appleAccount',
      'this.prisma.appleRenewalTask'
    ]
  },
  {
    name: 'v2-renewal-topup-audit-context-is-explicit-and-redacted',
    file: 'apps/api/src/id-business-v2/gift-cards/id-business-v2-gift-card-credit.service.ts',
    includes: [
      "source: 'renewal_workbench'",
      'sourceContext: {',
      'activationId: auditContext.activationId',
      'orderId: auditContext.orderId',
      'orderNo: auditContext.orderNo'
    ],
    excludes: ['code: input.code', 'code: dto.code']
  },
  {
    name: 'v2-manual-renewal-ui-is-permission-guarded-confirmed-and-truthful',
    file: 'apps/admin/src/v2/features/renewals/V2RenewalsView.vue',
    includes: [
      "hasUserPermission(authStore.user, 'apple.renewal_task.update')",
      "hasUserPermission(authStore.user, 'apple.order.create')",
      'idBusinessV2RenewalsApi.createManualRenewal',
      '确认续费并扣减余额',
      'result.balance.before',
      'result.balance.after',
      '<V2ConfirmDialog',
      'idempotencyKey'
    ],
    excludes: ['Apple 官网充值成功', '自动续费成功', '提交 Apple Worker']
  },
  {
    name: 'v2-stage2603-acceptance-verifies-real-http-db-evidence-and-cleans-up',
    file: 'scripts/acceptance-v2-stage2603.mjs',
    includes: [
      'assertLocalAcceptanceDatabase',
      'unauthorized.response.status === 401',
      'topup.executionBoundary.systemLedgerCredited === true',
      'topup.executionBoundary.appleOfficialTopupExecuted === false',
      'replay.idempotentReplay === true',
      'duplicateCode.response.status === 409',
      'ledgerEntries.length === 2',
      '!auditJson.includes(renewalGiftCardCode)',
      'appleOfficialExecutionRemainsFalse: true',
      'await cleanup()'
    ]
  },
  {
    name: 'v2-stage2603-acceptance-command-is-registered',
    file: 'package.json',
    includes: ['"acceptance:v2-stage2603": "node scripts/acceptance-v2-stage2603.mjs"']
  },
  {
    name: 'v2-renewal-open-schema-enforces-waiting-evidence-and-account-reservation',
    file: 'apps/api/prisma/migrations/20260726130000_id_business_v2_renewal_operations/migration.sql',
    includes: [
      "ADD VALUE 'waiting_external'",
      'CREATE TABLE "id_business_v2_renewal_operations"',
      'id_business_v2_renewal_operations_waiting_evidence_check',
      'id_business_v2_renewal_operations_completion_evidence_check',
      'id_business_v2_renewal_operations_source_type_key',
      'id_business_v2_renewal_operations_active_account_key'
    ],
    excludes: [
      'REFERENCES "renewal_tasks"',
      'REFERENCES "apple_orders"',
      'REFERENCES "apple_accounts"'
    ]
  },
  {
    name: 'v2-manual-renewal-api-is-permission-guarded',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewals.controller.ts',
    includes: [
      "@Get('workbench/manual-renewal-options')",
      "@Post(':activationId/manual-renewals')",
      "@RequirePermissions('apple.renewal_task.view', 'apple.renewal_task.update', 'apple.order.create')",
      'this.manualRenewalService.create'
    ]
  },
  {
    name: 'v2-manual-renewal-atomically-writes-financial-and-activation-evidence',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-manual-renewal.service.ts',
    includes: [
      'this.prisma.$transaction',
      'FOR UPDATE',
      'createManualRenewalOrderInTransaction',
      'this.balanceCalculator.calculateConsumption',
      'idBusinessV2BalanceLedger.create',
      'idBusinessV2Account.update',
      'idBusinessV2Order.update',
      "status: 'completed'",
      'idBusinessV2Activation.create',
      "'id_business_v2.renewal.manual.complete'",
      'systemBalanceConsumed: true',
      'activationCreated: true',
      'appleAutomationUsed: false'
    ],
    excludes: [
      "status: 'waiting_worker'",
      'appleOfficialExecuted: true',
      'this.prisma.appleRenewalTask'
    ]
  },
  {
    name: 'v2-renewal-reservation-blocks-normal-matching-and-locking',
    file: 'apps/api/src/id-business-v2/orders/id-business-v2-order-lock.service.ts',
    includes: [
      'idBusinessV2RenewalOperation.findFirst',
      'ACTIVE_RENEWAL_OPERATION_STATUSES',
      '该 ID 已被续费操作预占，请处理完成后再创建其他订单'
    ]
  },
  {
    name: 'v2-manual-renewal-ui-prefills-existing-data-and-shows-real-deduction',
    file: 'apps/admin/src/v2/features/renewals/V2RenewalsView.vue',
    includes: [
      "hasUserPermission(authStore.user, 'apple.renewal_task.update')",
      "hasUserPermission(authStore.user, 'apple.order.create')",
      'renewal.customer.id',
      'renewal.account.appleIdMasked',
      'renewal.maskedWebsiteAccount',
      'form.serviceOptionId',
      'idBusinessV2RenewalsApi.createManualRenewal',
      '确认续费并扣减余额',
      'idempotencyKey'
    ],
    excludes: ['Apple Worker', '一次性验证码', '自动开通成功', '人工标记成功']
  },
  {
    name: 'v2-stage2604-acceptance-verifies-waiting-order-db-boundary-and-cleans-up',
    file: 'scripts/acceptance-v2-stage2604.mjs',
    includes: [
      'assertLocalAcceptanceDatabase',
      'unauthorized.response.status === 401',
      "created.order.status === 'waiting_external'",
      'created.executionBoundary.systemBalanceConsumed === false',
      'created.executionBoundary.activationCreated === false',
      'created.executionBoundary.appleOfficialOpenExecuted === false',
      'targetLedgerCount === 0',
      'targetActivationCount === 0',
      'normalMatchingExcludedReservedAccount: true',
      'await cleanup()'
    ]
  },
  {
    name: 'v2-stage2604-acceptance-command-is-registered',
    file: 'package.json',
    includes: ['"acceptance:v2-stage2604": "node scripts/acceptance-v2-stage2604.mjs"']
  },
  {
    name: 'v2-renewal-cancel-schema-rejects-fake-orders-and-empty-reasons',
    file: 'apps/api/prisma/migrations/20260726140000_id_business_v2_renewal_cancel_requests/migration.sql',
    includes: [
      'ALTER COLUMN "target_order_id" DROP NOT NULL',
      'id_business_v2_renewal_operations_target_type_check',
      '"operation_type" = \'open\'',
      '"target_order_id" IS NOT NULL',
      '"operation_type" = \'cancel\'',
      '"target_order_id" IS NULL',
      'id_business_v2_renewal_operations_cancel_reason_check',
      'char_length(btrim("request_reason")) BETWEEN 2 AND 2000'
    ]
  },
  {
    name: 'v2-renewal-controller-does-not-expose-apple-automation-actions',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewals.controller.ts',
    includes: ["@Post(':activationId/manual-renewals')"],
    excludes: ['topup-credit', 'open-requests', 'cancel-requests', 'retry-worker', 'manual-input']
  },
  {
    name: 'v2-renewal-cancel-creates-waiting-operation-without-fake-local-or-apple-success',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewal-cancel.service.ts',
    includes: [
      'this.prisma.$transaction',
      'FOR UPDATE',
      'targetOrderId: null',
      "operationType: 'cancel'",
      "status: 'waiting_worker'",
      'requestReason: input.reason',
      'appleOfficialExecuted: false',
      'sourceActivationChanged: false',
      'systemBalanceChanged: false',
      'appleOfficialCancellationExecuted: false',
      'appleWorkerRequired: true',
      "nextStep: 'waiting_apple_cancellation'"
    ],
    excludes: [
      'idBusinessV2Order.create',
      'idBusinessV2BalanceLedger.create',
      'idBusinessV2Activation.update',
      'idBusinessV2Account.update',
      'automationTask.create',
      'this.prisma.appleRenewalTask'
    ]
  },
  {
    name: 'v2-renewal-page-does-not-expose-cancel-topup-or-worker-actions',
    file: 'apps/admin/src/v2/features/renewals/V2RenewalsView.vue',
    includes: ['idBusinessV2RenewalsApi.createManualRenewal', '录入续费订单'],
    excludes: [
      'idBusinessV2RenewalsApi.createCancelRequest',
      'idBusinessV2RenewalsApi.confirmTopupCredit',
      'idBusinessV2RenewalsApi.retryWorker',
      'Apple Worker',
      '一次性验证码'
    ]
  },
  {
    name: 'v2-renewal-cancel-mobile-confirmation-keeps-both-actions-visible',
    file: 'apps/admin/src/v2/styles/v2.css',
    includes: [
      '.el-dialog__footer > .v2-confirm-dialog__footer',
      'grid-template-columns: minmax(82px, 0.8fr) minmax(0, 1.7fr)',
      '.v2-confirm-dialog__footer .app-button.el-button'
    ]
  },
  {
    name: 'v2-stage2605-acceptance-verifies-waiting-cancel-db-boundary-and-cleans-up',
    file: 'scripts/acceptance-v2-stage2605.mjs',
    includes: [
      'assertLocalAcceptanceDatabase',
      'unauthorized.response.status === 401',
      'created.operation.targetOrderId === null',
      'created.executionBoundary.sourceActivationChanged === false',
      'created.executionBoundary.systemBalanceChanged === false',
      'created.executionBoundary.appleOfficialCancellationExecuted === false',
      'afterOrderCount === beforeOrderCount',
      'afterLedgerCount === beforeLedgerCount',
      'afterLegacyTasks === beforeLegacyTasks',
      'databaseRejectedFakeTargetOrder: true',
      'await cleanup()'
    ]
  },
  {
    name: 'v2-stage2605-acceptance-command-is-registered',
    file: 'package.json',
    includes: ['"acceptance:v2-stage2605": "node scripts/acceptance-v2-stage2605.mjs"']
  },
  {
    name: 'v2-renewal-worker-schema-requires-official-action-evidence',
    file: 'apps/api/prisma/migrations/20260726150000_id_business_v2_renewal_worker/migration.sql',
    includes: [
      '"worker_attempt_count" INTEGER NOT NULL DEFAULT 0',
      "'legacy_success_without_worker_evidence'",
      'id_business_v2_renewal_operations_execution_state_check',
      'id_business_v2_renewal_operations_worker_timestamps_check',
      'id_business_v2_renewal_operations_success_payload_check',
      "\"worker_result_payload\" ->> 'workerStatus' = 'success'",
      "\"worker_result_payload\" -> 'applePageEvidence' ->> 'actionType'",
      '^https://([a-z0-9-]+\\.)*apple\\.com(/|$)',
      "\"worker_result_payload\" -> 'applePageEvidence' ->> 'resultState' = 'completed'"
    ]
  },
  {
    name: 'v2-renewal-worker-consumes-three-actions-and-delegates-local-settlement',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewal.worker.ts',
    includes: [
      'implements OnModuleInit, OnModuleDestroy',
      "status: 'processing'",
      "if (result.status === 'success') return 'external_succeeded_pending_settlement'",
      "return 'waiting_verification'",
      "return 'waiting_manual'",
      'checkAmountSafetyLimit',
      "'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE'",
      "'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT'",
      "'id_business_v2_topup'",
      "'id_business_v2_open'",
      '`${errorCodePrefix}_safety_limit_exceeded`',
      'workerResultPayload: resultPayload',
      "'id_business_v2.renewal.worker.result'",
      "'Apple Worker 返回官网成功证据，已提交自动结算'",
      'this.settlementService.settle(operation.id)'
    ],
    excludes: [
      'idBusinessV2BalanceLedger.create',
      'idBusinessV2Activation.create',
      'idBusinessV2Account.update',
      'this.prisma.appleRenewalTask'
    ]
  },
  {
    name: 'v2-renewal-runtime-counts-only-current-fingerprint-settled-official-evidence',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewal.worker.ts',
    includes: [
      'REQUIRED_APPLE_ACTIONS',
      'idBusinessV2RenewalEvidence.findFirst',
      'workerConfigFingerprint: runtime.workerConfigFingerprint',
      "status: 'completed'",
      'appleOfficialExecuted: true',
      'settledAt:',
      'this.isAppleOfficialHttpsPage(evidence.pageUrl)',
      'verifiedCount',
      'allEvidenceVerified',
      'evidenceQueryErrorCode',
      'getSafeDatabaseErrorCode',
      'runtimeBlockedErrorCode',
      'workerLoopOperational',
      'required database migrations are missing',
      'productionAutomationReady',
      '当前 Worker 配置指纹'
    ]
  },
  {
    name: 'v2-renewal-worker-client-validates-official-evidence-for-all-actions',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-apple-action-worker.client.ts',
    includes: [
      "'topup' | 'open_subscription' | 'cancel_subscription'",
      "open_subscription: 'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON'",
      "topup: 'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE'",
      "open_subscription: 'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT'",
      'recipeStatus.valid',
      'safetyLimitStatus.configured',
      'apple_action_recipe_start_url_invalid',
      'apple_action_recipe_success_assertion_missing',
      'apple_action_safety_limit_missing',
      'safetyLimitHashes',
      "status === 'success' && !applePageEvidence",
      "'apple_action_worker_evidence_missing'",
      'normalizeOfficialUrl',
      'if (actionType !== taskType) return null',
      "if (resultState !== 'completed') return null"
    ]
  },
  {
    name: 'v2-renewal-controller-exposes-only-manual-renewal-writes',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewals.controller.ts',
    includes: [
      "@Get('workbench/manual-renewal-options')",
      "@Post(':activationId/manual-renewals')"
    ],
    excludes: ['worker-runtime', 'retry-worker', 'retry-settlement', 'resolve-failure']
  },
  {
    name: 'v2-renewal-ui-shows-manual-entry-and-real-balance-result',
    file: 'apps/admin/src/v2/features/renewals/V2RenewalsView.vue',
    includes: [
      '录入续费订单',
      'idBusinessV2RenewalsApi.createManualRenewal',
      'result.balance.before',
      'result.balance.after',
      '续费完成'
    ],
    excludes: ['getWorkerRuntime', 'retryWorker', 'Apple Worker 运行状态', '人工标记成功']
  },
  {
    name: 'v2-renewal-ui-keeps-apple-automation-out-of-the-manual-flow',
    file: 'apps/admin/src/v2/features/renewals/V2RenewalsView.vue',
    includes: ['录入续费订单', '确认续费并扣减余额', 'apple.order.create'],
    excludes: ['官网证据', 'workerRuntime', '一次性验证码', '设备确认', '默认验证通过']
  },
  {
    name: 'v2-manual-renewal-reuses-existing-accounting-tables-without-new-schema',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-manual-renewal.service.ts',
    includes: [
      'idBusinessV2Order',
      'idBusinessV2BalanceLedger',
      'idBusinessV2Account',
      'idBusinessV2Activation'
    ],
    excludes: ['idBusinessV2RenewalManualInput', 'verification_code']
  },
  {
    name: 'v2-manual-renewal-is-transactional-idempotent-and-audited',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-manual-renewal.service.ts',
    includes: [
      'this.prisma.$transaction',
      'FOR UPDATE',
      'idempotencyKey: input.idempotencyKey',
      'buildManualRenewalReplayResult',
      "entryType: 'order_consumption'",
      "'id_business_v2.renewal.manual.complete'",
      'manualAccountingCompleted: true'
    ],
    excludes: ['console.log', "status: 'waiting_worker'", 'appleOfficialExecuted: true']
  },
  {
    name: 'v2-manual-renewal-api-is-permission-guarded',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewals.controller.ts',
    includes: [
      "@Post(':activationId/manual-renewals')",
      "@RequirePermissions('apple.renewal_task.view', 'apple.renewal_task.update', 'apple.order.create')",
      'this.manualRenewalService.create(activationId, dto, operator)'
    ],
    excludes: ['manual-input', 'this.renewalWorker']
  },
  {
    name: 'v2-manual-renewal-ui-reports-only-persisted-accounting-success',
    file: 'apps/admin/src/v2/features/renewals/V2RenewalsView.vue',
    includes: [
      'idBusinessV2RenewalsApi.createManualRenewal',
      'result.idempotentReplay',
      'result.order.orderNo',
      'result.balance.before',
      'result.balance.after'
    ],
    excludes: ['一次性验证码', '设备确认', 'submitManualInput', '提交 Apple Worker']
  },
  {
    name: 'v2-stage2803-readiness-gate-is-current-fingerprint-and-read-only',
    file: 'scripts/acceptance-v2-stage2803-readiness.mjs',
    includes: [
      'idBusinessV2RenewalEvidence.findFirst',
      'workerConfigFingerprint: runtime.workerConfigFingerprint',
      "status: 'completed'",
      'appleOfficialExecuted: true',
      'settledAt:',
      'isAppleOfficialHttpsPage(row.pageUrl)',
      'automaticReadyCount',
      'verifiedCount',
      '三类证据必须使用当前 workerConfigFingerprint',
      'if (strict && !result.ok) process.exitCode = 1'
    ],
    excludes: [
      'idBusinessV2RenewalEvidence.create',
      'idBusinessV2RenewalOperation.update',
      'idBusinessV2RenewalOperation.create'
    ]
  },
  {
    name: 'v2-stage2803-readiness-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2803:readiness": "npm run build --workspace @apple-business/api && node scripts/acceptance-v2-stage2803-readiness.mjs"'
    ]
  },
  {
    name: 'v2-stage2803-production-smoke-requires-real-three-action-evidence',
    file: 'scripts/acceptance-v2-stage2803-production.mjs',
    includes: [
      'V2803 production automation input permissions must be 0600',
      'allowDestructiveActions=true is required',
      'requireFullCoverage=true is required',
      'expectedWorkerConfigFingerprint',
      'assertRuntime',
      'recipeValid',
      'safetyLimitConfigured',
      'assertAmountWithinRuntimeLimit',
      'topup-credit',
      'open-requests',
      'cancel-requests',
      'assertCompletedDetail',
      'appleOfficialExecuted !== true',
      'workerConfigFingerprint',
      'isAppleOfficialHttpsPage',
      'payloadHash',
      'productionAutomationReady !== true',
      'v2803Complete: false'
    ]
  },
  {
    name: 'v2-stage2803-production-smoke-command-and-safe-template-exist',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2803:production": "node scripts/acceptance-v2-stage2803-production.mjs"'
    ]
  },
  {
    name: 'v2-stage2803-production-smoke-template-is-disabled-by-default',
    file: 'scripts/fixtures/v2803-production-automation-smoke.example.json',
    includes: [
      '"allowDestructiveActions": false',
      '"requireFullCoverage": false',
      '"execute": false',
      '"topup"',
      '"open"',
      '"cancel"'
    ]
  },
  {
    name: 'v2-stage2606-acceptance-verifies-real-worker-manual-fallback-and-cleans-up',
    file: 'scripts/acceptance-v2-stage2606.mjs',
    includes: [
      'assertLocalAcceptanceDatabase',
      'unauthorizedRuntime.response.status === 401',
      'workerLoopEnabled === true',
      "workerErrorCode === 'apple_action_worker_recipe_required'",
      "payload.workerStatus === 'manual_required'",
      'appleOfficialExecuted === false',
      'workbenchReturnedAllThreeWorkerResults: true',
      'databaseRejectedManualResultAsFakeSuccess: true',
      'responsesAndAuditsContainNoSecrets: true',
      'await cleanup()'
    ]
  },
  {
    name: 'v2-renewal-settlement-schema-requires-immutable-official-evidence',
    file: 'apps/api/prisma/migrations/20260726160000_id_business_v2_renewal_settlement/migration.sql',
    includes: [
      'CREATE TABLE "id_business_v2_renewal_evidence"',
      'id_business_v2_renewal_evidence_page_url_check',
      'id_business_v2_renewal_evidence_payload_hash_check',
      'id_business_v2_renewal_operations_resolution_state_check',
      'id_business_v2_renewal_evidence_immutable',
      'renewal evidence is immutable',
      'completed renewal operation requires immutable Apple evidence'
    ]
  },
  {
    name: 'v2-renewal-settlement-is-transactional-and-action-specific',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewal-settlement.service.ts',
    includes: [
      'this.prisma.$transaction',
      'idBusinessV2RenewalEvidence.create',
      "entryType: 'order_consumption'",
      "status: 'completed'",
      'idBusinessV2Activation.create',
      "autoRenewalStatus: 'disabled'",
      "entryType: 'gift_card_withdrawal'",
      'failureResolution: resolution',
      "'apple.balance.adjust'"
    ],
    excludes: ['this.prisma.appleRenewalTask']
  },
  {
    name: 'v2-manual-renewal-result-is-returned-by-the-guarded-create-api',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewals.controller.ts',
    includes: [
      "@Post(':activationId/manual-renewals')",
      "@RequirePermissions('apple.renewal_task.view', 'apple.renewal_task.update', 'apple.order.create')",
      'return this.manualRenewalService.create(activationId, dto, operator)'
    ],
    excludes: ['retry-settlement', 'resolve-failure', 'renewalSettlementService']
  },
  {
    name: 'v2-manual-renewal-ui-shows-real-order-and-balance-result',
    file: 'apps/admin/src/v2/features/renewals/V2RenewalsView.vue',
    includes: [
      'result.order.orderNo',
      'result.balance.before',
      'result.balance.after',
      '未重复扣款',
      '续费完成'
    ],
    excludes: ['Apple 官网证据', 'retrySettlement', 'resolveFailure', '人工标记成功']
  },
  {
    name: 'v2-stage2607-acceptance-verifies-evidence-settlement-and-failure-reversal',
    file: 'scripts/acceptance-v2-stage2607.mjs',
    includes: [
      'assertLocalAcceptanceDatabase',
      "includes('v2607_acceptance')",
      'evidenceMutationRejected',
      'completionWithoutEvidenceRejected',
      "failedTopupResolved.failureResolution?.type === 'topup_reversed'",
      "failedOpenResolved.failureResolution?.type === 'open_released'",
      'topupEvidenceDidNotDoubleCreditSystemBalance: true',
      'responsesAndAuditsContainNoSecrets: true'
    ]
  },
  {
    name: 'v2-stage2607-acceptance-command-is-registered',
    file: 'package.json',
    includes: ['"acceptance:v2-stage2607": "node scripts/acceptance-v2-stage2607.mjs"']
  },
  {
    name: 'v2-binance-otc-collector-uses-official-public-contract-without-fallback-rate',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-binance-otc.collector.ts',
    includes: [
      'https://www.binance.com/bapi/c2c/v1/public/c2c/agent/ad-list',
      "side === 'merchant_buy' ? 'SELL' : 'BUY'",
      "tradeType === 'SELL' ? 'PRICE_DESC' : 'PRICE_ASC'",
      "sourceContract: 'binance-public-agent-ad-list-v1'",
      'new Prisma.Decimal(String(value))',
      "'binance_otc_timeout'",
      "'binance_otc_http_error'",
      "'binance_otc_provider_error'",
      "'binance_otc_empty_side'"
    ],
    excludes: [
      'p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search',
      'averageBuyRate',
      'averageSellRate',
      'midRate',
      'fallbackRate',
      'defaultRate'
    ]
  },
  {
    name: 'v2-binance-otc-collector-tests-real-direction-errors-and-no-fallback',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-binance-otc.collector.spec.ts',
    includes: [
      "expect(result.merchantBuy.tradeType).toBe('SELL')",
      "expect(result.merchantSell.tradeType).toBe('BUY')",
      'without inventing replacement quotes',
      'instead of returning a default rate',
      "code: 'binance_otc_http_error'",
      "code: 'binance_otc_empty_side'",
      "code: 'binance_otc_timeout'"
    ]
  },
  {
    name: 'v2-binance-otc-collector-is-an-exported-isolated-v2-module',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.module.ts',
    includes: [
      "import { IdBusinessV2BinanceOtcCollector } from './id-business-v2-binance-otc.collector'",
      'providers: [',
      'exports: [',
      'IdBusinessV2BinanceOtcCollector,'
    ]
  },
  {
    name: 'v2-binance-otc-module-is-registered-without-reusing-legacy-exchange-service',
    file: 'apps/api/src/id-business-v2/id-business-v2.module.ts',
    includes: [
      "import { IdBusinessV2ExchangeRatesModule } from './exchange-rates/public-api'",
      'IdBusinessV2ExchangeRatesModule'
    ],
    excludes: ["from '../exchange-rates/exchange-rates.module'"]
  },
  {
    name: 'v2-stage2701-acceptance-runs-built-collector-against-live-binance',
    file: 'scripts/acceptance-v2-stage2701.mjs',
    includes: [
      "require('../apps/api/dist/id-business-v2/exchange-rates/id-business-v2-binance-otc.collector.js')",
      'const result = await collector.collect()',
      "assert.equal(result.merchantBuy.tradeType, 'SELL')",
      "assert.equal(result.merchantSell.tradeType, 'BUY')",
      'businessCalculationsDeferred',
      "effectiveQuoteFiltering: 'V2703'",
      "midRate: 'V2704'"
    ]
  },
  {
    name: 'v2-stage2701-acceptance-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2701": "npm run build --workspace @apple-business/api && node scripts/acceptance-v2-stage2701.mjs"'
    ]
  },
  {
    name: 'v2-okx-otc-collector-uses-official-domain-public-contract-without-fallback-rate',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-okx-otc.collector.ts',
    includes: [
      'https://www.okx.com/v3/c2c/tradingOrders/books',
      "side === 'merchant_buy' ? 'buy' : 'sell'",
      "sourceContract: 'okx-public-trading-orders-books-v3'",
      'NON_MERCHANT_TYPES.has(merchantType)',
      'new Prisma.Decimal(String(value))',
      "'okx_otc_timeout'",
      "'okx_otc_http_error'",
      "'okx_otc_provider_error'",
      "'okx_otc_empty_side'"
    ],
    excludes: [
      "from '../../exchange-rates",
      'averageBuyRate',
      'averageSellRate',
      'midRate',
      'fallbackRate',
      'defaultRate'
    ]
  },
  {
    name: 'v2-okx-otc-collector-tests-real-direction-errors-and-no-fallback',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-okx-otc.collector.spec.ts',
    includes: [
      "expect(result.merchantBuy.sideParam).toBe('buy')",
      "expect(result.merchantSell.sideParam).toBe('sell')",
      'without inventing replacement quotes',
      'instead of returning a default rate',
      "code: 'okx_otc_http_error'",
      "code: 'okx_otc_empty_side'",
      "code: 'okx_otc_timeout'"
    ]
  },
  {
    name: 'v2-okx-otc-collector-is-exported-with-binance-from-isolated-v2-module',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.module.ts',
    includes: [
      "import { IdBusinessV2OkxOtcCollector } from './id-business-v2-okx-otc.collector'",
      'providers: [',
      'exports: [',
      'IdBusinessV2OkxOtcCollector,'
    ]
  },
  {
    name: 'v2-stage2702-acceptance-runs-built-collector-against-live-okx',
    file: 'scripts/acceptance-v2-stage2702.mjs',
    includes: [
      "require('../apps/api/dist/id-business-v2/exchange-rates/id-business-v2-okx-otc.collector.js')",
      'const result = await collector.collect()',
      "assert.equal(result.merchantBuy.sideParam, 'buy')",
      "assert.equal(result.merchantSell.sideParam, 'sell')",
      'businessCalculationsDeferred',
      "effectiveQuoteFiltering: 'V2703'",
      "midRate: 'V2704'"
    ]
  },
  {
    name: 'v2-stage2702-acceptance-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2702": "npm run build --workspace @apple-business/api && node scripts/acceptance-v2-stage2702.mjs"'
    ]
  },
  {
    name: 'v2-otc-average-service-requires-quality-samples-and-decimal-platform-averages',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-otc-average.service.ts',
    includes: [
      'minCompletedOrderCount: 10',
      "minCompletionRate: new Prisma.Decimal('0.9')",
      "maxPriceDeviationRate: new Prisma.Decimal('0.03')",
      'minValidAdsPerSide: 3',
      'Promise.allSettled',
      'qualityExclusionReason',
      'this.median',
      'validSamples:',
      'combinedMerchantBuyAverageRateToRmb',
      'combinedMerchantSellAverageRateToRmb',
      'Prisma.Decimal.ROUND_HALF_UP',
      "'otc_average_provider_collection_failed'",
      "'otc_average_insufficient_valid_quotes'"
    ],
    excludes: ["from '../../exchange-rates", 'midRate', 'midPrice', 'fallbackRate', 'defaultRate']
  },
  {
    name: 'v2-otc-average-tests-filter-reasons-equal-platform-weight-and-no-fallback',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-otc-average.service.spec.ts',
    includes: [
      "toBe('6.71000000')",
      'filters missing, low-quality and outlier quotes with explicit reason counts',
      'missing_tradable_amount: 1',
      'low_completion_rate: 1',
      'price_outlier: 1',
      'expect(summary.validSamples).toHaveLength(3)',
      'requires at least three valid ads for every provider and side',
      'weights the two platform averages equally even when sample counts differ',
      'never returns a one-platform fallback average'
    ]
  },
  {
    name: 'v2-otc-average-service-is-exported-from-isolated-v2-module',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.module.ts',
    includes: [
      "import { IdBusinessV2OtcAverageService } from './id-business-v2-otc-average.service'",
      'IdBusinessV2OtcAverageService'
    ]
  },
  {
    name: 'v2-stage2703-acceptance-runs-real-two-provider-filter-and-average',
    file: 'scripts/acceptance-v2-stage2703.mjs',
    includes: [
      'new IdBusinessV2BinanceOtcCollector()',
      'new IdBusinessV2OkxOtcCollector()',
      'const result = await service.collectAndAverage()',
      'side.validAdCount >= result.policy.minValidAdsPerSide',
      'side.validSamples.length',
      'result.combinedMerchantBuyAverageRateToRmb.equals(expectedCombinedBuy)',
      'result.combinedMerchantSellAverageRateToRmb.equals(expectedCombinedSell)',
      "midRate: 'V2704'",
      "persistence: 'V2705'",
      "apiAndPage: 'V2706'"
    ]
  },
  {
    name: 'v2-stage2703-acceptance-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2703": "npm run build --workspace @apple-business/api && node scripts/acceptance-v2-stage2703.mjs"'
    ]
  },
  {
    name: 'v2-otc-mid-rate-uses-the-same-decimal-average-result',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-otc-mid-rate.service.ts',
    includes: [
      'IdBusinessV2OtcAverageService',
      'const averageResult = await this.averageService.collectAndAverage()',
      'return this.calculate(averageResult)',
      'midRateToRmb:',
      '.combinedMerchantBuyAverageRateToRmb',
      '.plus(averageResult.combinedMerchantSellAverageRateToRmb)',
      '.div(TWO)',
      'Prisma.Decimal.ROUND_HALF_UP',
      "'otc_mid_rate_invalid_average_result'"
    ],
    excludes: [
      'IdBusinessV2BinanceOtcCollector',
      'IdBusinessV2OkxOtcCollector',
      'Promise.allSettled',
      'fallbackRate',
      'defaultRate',
      'cachedRate'
    ]
  },
  {
    name: 'v2-otc-mid-rate-tests-formula-rounding-same-batch-and-no-fallback',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-otc-mid-rate.service.spec.ts',
    includes: [
      'calculates the workbook buy-sell midpoint from the same average result',
      "toBe('6.76000000')",
      'uses Decimal ROUND_HALF_UP at eight decimal places',
      "toBe('6.70000001')",
      'collects the two-platform average exactly once and preserves its batch evidence',
      'toHaveBeenCalledTimes(1)',
      'propagates average collection failures without a cached or default midpoint'
    ]
  },
  {
    name: 'v2-otc-mid-rate-service-is-exported-from-isolated-v2-module',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.module.ts',
    includes: [
      "import { IdBusinessV2OtcMidRateService } from './id-business-v2-otc-mid-rate.service'",
      'IdBusinessV2OtcMidRateService'
    ]
  },
  {
    name: 'v2-stage2704-acceptance-runs-one-real-average-batch-and-mid-rate',
    file: 'scripts/acceptance-v2-stage2704.mjs',
    includes: [
      'new IdBusinessV2BinanceOtcCollector()',
      'new IdBusinessV2OkxOtcCollector()',
      'const result = await service.collectAndCalculate()',
      'assert.equal(averageCollectionCallCount, 1)',
      'assert.strictEqual(result.platforms, sourceAverageResult.platforms)',
      'Prisma.Decimal.ROUND_HALF_UP',
      'result.midRateToRmb.equals(expectedMidRate)',
      'sameAverageBatchVerified: true',
      "persistence: 'V2705'",
      "apiAndPage: 'V2706'"
    ]
  },
  {
    name: 'v2-stage2704-acceptance-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2704": "npm run build --workspace @apple-business/api && node scripts/acceptance-v2-stage2704.mjs"'
    ]
  },
  {
    name: 'v2-exchange-rate-schema-separates-runs-snapshots-providers-and-samples',
    file: 'apps/api/prisma/schema.prisma',
    includes: [
      'enum IdBusinessV2ExchangeRateRunStatus',
      'enum IdBusinessV2ExchangeRateTriggerType',
      'model IdBusinessV2ExchangeRateRun',
      'model IdBusinessV2ExchangeRateSnapshot',
      'model IdBusinessV2ExchangeRateProviderSnapshot',
      'model IdBusinessV2ExchangeRateQuoteSample',
      'combinedMerchantBuyAverageRateToRmb',
      'combinedMerchantSellAverageRateToRmb',
      'midRateToRmb',
      'sourceContract',
      'sourceUrl',
      'excludedPriceOutlier',
      'paymentMethods'
    ]
  },
  {
    name: 'v2-exchange-rate-migration-enforces-complete-immutable-success-evidence',
    file: 'apps/api/prisma/migrations/20260726170000_id_business_v2_exchange_rate_snapshots/migration.sql',
    includes: [
      'id_business_v2_exchange_rate_runs_state_check',
      'id_business_v2_exchange_rate_provider_counts_check',
      'id_business_v2_exchange_rate_quote_samples_quality_check',
      'successful exchange-rate run requires exactly one snapshot',
      'successful exchange-rate snapshot requires four provider-side records',
      'exchange-rate valid sample counts do not reconcile',
      'DEFERRABLE INITIALLY DEFERRED',
      'finished exchange-rate runs are immutable',
      'exchange-rate snapshot evidence is immutable'
    ]
  },
  {
    name: 'v2-exchange-rate-persistence-is-transactional-and-never-fakes-failure-success',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rate-persistence.service.ts',
    includes: [
      'status: ',
      "'running'",
      'const result = await this.midRateService.collectAndCalculate()',
      'return await this.persistSuccess(',
      'return this.prisma.$transaction(async (tx) =>',
      'idBusinessV2ExchangeRateSnapshot.create',
      'idBusinessV2ExchangeRateProviderSnapshot.create',
      'idBusinessV2ExchangeRateQuoteSample.createMany',
      "status: 'success'",
      "status: 'failed'",
      'errorDetails: failure.details',
      'IdBusinessV2ExchangeRateRunError'
    ],
    excludes: [
      "from '../../exchange-rates",
      'fallbackRate',
      'defaultRate',
      'cachedRate',
      'merchantId',
      'nickName',
      'publicUserId'
    ]
  },
  {
    name: 'v2-exchange-rate-persistence-tests-success-failure-redaction-and-triggers',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rate-persistence.service.spec.ts',
    includes: [
      'atomically saves one final snapshot, four provider sides and every valid sample',
      'toHaveBeenCalledTimes(4)',
      'validSampleCount: 12',
      'stores a provider failure and never creates a success snapshot',
      'persists both provider failures without raw exception payloads',
      'sanitizes unexpected collection or persistence errors',
      'rolls back failed success persistence before recording the failed run',
      'requires a real operator for manual runs'
    ]
  },
  {
    name: 'v2-exchange-rate-persistence-service-is-exported-from-isolated-v2-module',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.module.ts',
    includes: [
      "import { IdBusinessV2ExchangeRatePersistenceService } from './id-business-v2-exchange-rate-persistence.service'",
      'IdBusinessV2ExchangeRatePersistenceService'
    ]
  },
  {
    name: 'v2-stage2705-acceptance-requires-isolated-db-and-real-live-persistence',
    file: 'scripts/acceptance-v2-stage2705.mjs',
    includes: [
      "includes('v2705_acceptance')",
      'new IdBusinessV2BinanceOtcCollector()',
      'new IdBusinessV2OkxOtcCollector()',
      "triggerType: 'system'",
      'persistedSuccess.snapshot.providerSnapshots.length, 4',
      'providerSnapshot.validSamples.length',
      "triggerType: 'scheduled'",
      'persistedFailure.snapshot, null',
      'successRequiresCompleteSnapshot: true',
      'snapshotEvidenceIsImmutable: true'
    ]
  },
  {
    name: 'v2-stage2705-acceptance-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2705": "npm run build --workspace @apple-business/api && node scripts/acceptance-v2-stage2705.mjs"'
    ]
  },
  {
    name: 'v2-exchange-rate-runtime-permissions-and-single-running-batch-are-migrated',
    file: 'apps/api/prisma/migrations/20260726180000_id_business_v2_exchange_rate_runtime/migration.sql',
    includes: [
      "'apple.exchange_rate.view'",
      "'apple.exchange_rate.collect'",
      "'finance', 'operation', 'technician'",
      'WHERE role."code" = \'operation\'',
      'CREATE UNIQUE INDEX "id_business_v2_exchange_rate_single_running_idx"',
      'WHERE "status" = \'running\''
    ]
  },
  {
    name: 'v2-exchange-rate-api-separates-latest-failure-last-success-and-manual-collection',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.controller.ts',
    includes: [
      "@Controller('id-business-v2/exchange-rates')",
      "@RequirePermissions('apple.exchange_rate.view')",
      "@Get('overview')",
      "@Get('runtime')",
      "@Post('collect')",
      "'apple.exchange_rate.collect'",
      "@Get(':id')"
    ]
  },
  {
    name: 'v2-exchange-rate-query-service-reads-immutable-history-without-fallback',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.service.ts',
    includes: [
      'async list(',
      'async getOverview()',
      "where: { status: 'success' }",
      'latestRun:',
      'lastSuccess:',
      'providerSnapshots',
      'validSamples',
      'midRateToRmb.toString()'
    ],
    excludes: ['fallbackRate', 'defaultRate', 'cachedRate', "from '../../exchange-rates"]
  },
  {
    name: 'v2-exchange-rate-collector-has-no-background-schedule',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rate-manual-collector.service.ts',
    includes: [
      "mode: 'manual_only'",
      'async collectManual(',
      'recoverStaleRuns',
      'IdBusinessV2ExchangeRateBusyError',
      "triggerType: 'manual'"
    ],
    excludes: [
      'fallbackRate',
      'defaultRate',
      'cachedRate',
      'runScheduled',
      'setInterval',
      'OnModuleInit',
      'ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED',
      'ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP',
      "triggerType: 'scheduled'"
    ]
  },
  {
    name: 'v2-exchange-rate-page-shows-real-success-failure-history-and-permission-gated-collection',
    file: 'apps/admin/src/v2/features/exchange-rates/V2ExchangeRatesView.vue',
    includes: [
      '最后成功中间价',
      "overview?.latestRun?.status === 'failed'",
      'idBusinessV2ExchangeRatesApi.overview()',
      'idBusinessV2ExchangeRatesApi.runtime()',
      'idBusinessV2ExchangeRatesApi.collect()',
      'idBusinessV2ExchangeRatesApi.get(item.id)',
      "'apple.exchange_rate.collect'",
      'snapshot.validSamples'
    ],
    excludes: ['mockData', '模拟成功', '默认汇率', '编辑汇率', '人工标记成功']
  },
  {
    name: 'v2-stage2706-acceptance-verifies-live-auto-manual-failure-permissions-and-locking',
    file: 'scripts/acceptance-v2-stage2706.mjs',
    includes: [
      "includes('v2706_acceptance')",
      'runtime.automaticCollectionEnabled',
      'waitForScheduledSuccess()',
      "'/id-business-v2/exchange-rates/collect'",
      'manualDetail.providerSnapshots.length, 4',
      'conflict.response.status, 409',
      'overviewAfterFailure.latestRun.status',
      'overviewAfterFailure.lastSuccess.id',
      'readonlyCollect.response.status, 403',
      'auditContainsNoQuoteOrMerchantIdentity: true'
    ]
  },
  {
    name: 'v2-stage2706-acceptance-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2706": "npm run build --workspace @apple-business/api && node scripts/acceptance-v2-stage2706.mjs"'
    ]
  },
  {
    name: 'v2-stage2606-acceptance-command-is-registered',
    file: 'package.json',
    includes: ['"acceptance:v2-stage2606": "node scripts/acceptance-v2-stage2606.mjs"']
  },
  {
    name: 'v2-activation-page-uses-real-read-api-without-manual-success',
    file: 'apps/admin/src/v2/features/activations/V2ActivationsView.vue',
    includes: [
      'idBusinessV2ActivationsApi.list',
      'idBusinessV2ActivationsApi.get',
      '到期状态',
      'handleSortChange',
      'el-pagination',
      'V2AsyncRegion',
      '开通记录详情'
    ],
    excludes: ['模拟数据', 'mockData', '人工标记', '标记成功', 'createActivation']
  },
  {
    name: 'v2-activation-page-is-routed-ready-and-permission-guarded',
    file: 'apps/admin/src/v2/features/activations/manifest.ts',
    includes: [
      "import('./V2ActivationsView.vue')",
      "key: 'activation-records'",
      "permission: 'apple.activation.view'"
    ]
  },
  {
    name: 'v2-stage8-acceptance-verifies-real-completion-and-cleans-up',
    file: 'scripts/acceptance-v2-stage8.mjs',
    includes: [
      'assertLocalAcceptanceDatabase',
      'unauthorized.response.status === 401',
      'missingConsumption.response.status === 409',
      'activationCountBeforeConsumption === 0',
      'completionCreatedActivationAtomically: true',
      'completionReplayWasIdempotent: true',
      'oneOrderHasOneActivation: true',
      'dueStatusCalculatedOnServer: true',
      'completionAuditContainsNoSecrets: true',
      'await cleanup()'
    ]
  },
  {
    name: 'v2-order-entry-route-is-ready-and-permission-guarded',
    file: 'apps/admin/src/v2/features/order-entry/manifest.ts',
    includes: [
      "import('./V2OrderEntryView.vue')",
      "key: 'order-entry'",
      "permission: 'apple.order.create'"
    ]
  },
  {
    name: 'capability-matrix-admin-page-routed',
    file: 'apps/admin/src/router/index.ts',
    includes: ['CapabilityMatrixView', "'capability-matrix': CapabilityMatrixView"]
  },
  {
    name: 'capability-matrix-admin-menu-visible',
    file: 'apps/admin/src/config/modules.ts',
    includes: [
      "key: 'capability-matrix'",
      "route: '/system/capabilities'",
      "'ops-monitor', 'capability-matrix', 'platform-status'"
    ]
  },
  {
    name: 'admin-module-copy-does-not-claim-execution-ready',
    file: 'apps/admin/src/config/modules.ts',
    includes: [
      "title: 'ID 自动化与人工工作台'",
      '缺 Apple 官网/动作/余额 Worker 证据时只创建人工任务，不能写成功',
      'ID 系统余额快照（非官网实时）',
      'auto 只有外部平台 Adapter 与 HTTP 2xx 证据满足后才启用',
      '外部自动发货只有平台 Adapter 返回真实成功回执后才会确认',
      '只有真实成功回执才算外部补发，人工确认是兜底',
      'Worker 配置与证据状态',
      '入队/转人工不等于成功',
      "ready: '入口可用'"
    ],
    excludes: [
      "title: 'ID 自动化工作台'",
      "'Apple ID 自动化 Worker'",
      "'ID 系统余额快照'",
      '支持外部平台真实补发和人工确认兜底',
      '监控 API、数据库、Redis、队列、定时任务、自动化服务、文件存储和磁盘',
      "'自动化服务状态'",
      '自动化服务和平台授权配置状态',
      "ready: '可用'"
    ]
  },
  {
    name: 'apple-order-entry-new-customer-draft-does-not-fake-created',
    file: 'apps/admin/src/views/apple/AppleOrderEntryView.vue',
    includes: [
      'saveNewCustomerDraft',
      'newCustomerDraft.value = buildCustomerProfilePayload',
      '客户资料已加入订单草稿；提交订单成功后才会同步到客户管理',
      'submitOrder',
      'appleOrdersApi.create'
    ],
    excludes: ['客户资料已加入订单，提交订单时会同步到客户管理']
  },
  {
    name: 'launch-checklist-admin-cannot-fake-manual-gate-passed',
    file: 'apps/admin/src/views/system/LaunchAuditView.vue',
    includes: [
      "const cliVerifiedManualGateIds = new Set(['telegram_test', 'prod_env', 'git_baseline'])",
      'canMarkPassed',
      '首版手工门禁不能在页面直接标记通过；请完成真实校验后使用 npm run launch:checklist 写入证据',
      '上线检查清单已保存；首版手工门禁通过仍必须由真实校验脚本写入',
      '首版手工门禁必须由 npm run launch:checklist 真实校验后写入'
    ],
    excludes: ["ElMessage.success('上线检查清单已保存')"]
  },
  {
    name: 'launch-audit-release-blockers-report-visible',
    file: 'apps/admin/src/views/system/LaunchAuditView.vue',
    includes: [
      '实时发布阻塞报告',
      'opsApi.runReleaseBlockers',
      'releaseBlockersResult',
      'releaseBlockerSections',
      'releaseBlockersRunning',
      'releaseBlockersLoadError',
      '必须先处理',
      '半自动可后补',
      '证据警告',
      'releaseBlockersResult.nextActions',
      'releaseBlockersResult.repairSteps',
      'getReleaseRepairStepTone',
      '不会写数据库、不会发送通知、不会改发布模式',
      '发布阻塞报告发现未完成项，请按报告处理'
    ]
  },
  {
    name: 'launch-checklist-api-cannot-fake-manual-gate-passed',
    file: 'apps/api/src/maintenance/maintenance.service.ts',
    includes: [
      'assertRequiredManualGatesAreNotMarkedPassedFromAdmin',
      'previousStatusById.get(item.id) !==',
      'cannot be marked passed from launch checklist page; use npm run launch:checklist after real verification'
    ]
  },
  {
    name: 'launch-checklist-manual-gate-passed-guard-tested',
    file: 'apps/api/src/maintenance/maintenance.service.spec.ts',
    includes: [
      'rejects marking first-release manual gates as passed from generic checklist save',
      'keeps already verified manual gates passed when saving checklist edits',
      'prod_env cannot be marked passed from launch checklist page; use npm run launch:checklist after real verification'
    ]
  },
  {
    name: 'design-docs-do-not-claim-code-auto-delivery-by-default',
    file: 'docs/UI_DESIGN.md',
    includes: [
      '兑换码默认按半自动发货设计，外部自动发货必须显示平台回执证据',
      '半自动发货或外部发货成功后的交付话术',
      '官网状态检测、系统余额快照、需 Worker 的动作任务',
      '兑换码半自动与外部发货',
      'auto 证据门禁',
      '外部补发证据、人工确认记录'
    ],
    excludes: [
      'Apple ID 代充业务和兑换码自动发货业务必须在菜单',
      '“发货模板”归兑换码自动发货',
      '查询余额、检测状态、取消订阅、自动充值',
      '### 6.3 兑换码自动发货'
    ]
  },
  {
    name: 'staging-drill-does-not-claim-code-auto-delivery-by-default',
    file: 'docs/STAGING_DRILL.md',
    includes: [
      '兑换码半自动与外部发货业务',
      '执行人工确认发货，并验证防重复发货和审计记录',
      '如已配置外部发货 Adapter，执行外部发货并验证真实 HTTP 成功回执',
      '未配置时明确记录为未验收',
      '外部补发证据或人工确认记录'
    ],
    excludes: ['兑换码自动发货业务：', '执行发货并验证防重复发货。']
  },
  {
    name: 'capability-matrix-page-shows-real-boundaries',
    file: 'apps/admin/src/views/system/CapabilityMatrixView.vue',
    includes: [
      '真实能力矩阵',
      '系统余额快照',
      '外部平台发货',
      '平台业务 API 调用',
      '示例 URL 会被后端拦截',
      'deliveryMode=auto',
      '不能用目录价写成功',
      'opsApi.appleWebGateways()',
      'opsApi.automationWorkers()',
      'maintenance-mode-guard',
      'system-announcement-banner',
      'feature-flag-config',
      'menu-theme-config',
      'router.beforeEach',
      'feature_flags',
      '/maintenance/feature-flags/effective',
      'featureFlagKey',
      'maintenance_menu_config',
      'maintenance_theme_config'
    ]
  },
  {
    name: 'capability-matrix-current-production-settings-visible',
    file: 'apps/admin/src/views/system/CapabilityMatrixView.vue',
    includes: [
      '当前生产设置快照',
      'id="current-settings"',
      '当前设置',
      'productionSettingItems',
      'Promise.allSettled',
      '部分运行状态加载失败',
      'FIRST_RELEASE_MODE=',
      'APPLE_WEB_CHECK_WORKER_ENABLED=',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=',
      'role=',
      '配置异常',
      'APPLE_ACTION_WORKER_COMMAND=',
      'APPLE_BALANCE_WORKER_COMMAND=',
      '已配置待验收',
      '你填的节点订阅',
      '当前卡点',
      '下一步命令',
      'primaryProductionCommand',
      'gatewaySubscriptionVisibilityText',
      'gatewaySubscriptionBoundaryText',
      '不能当作 Apple 官网 Worker 可用',
      'apple-action:contract-check -- --strict',
      'apple-balance:contract-check -- --strict',
      '当前配置指纹下的 5 类真实 Apple 页面成功证据',
      '当前配置指纹下的 Apple 官网余额成功证据',
      'Apple 出口配置',
      '满足门禁前置',
      'APPLE_WEB_CHECK_PROXY_SERVER=',
      'APPLE_WEB_CHECK_SING_BOX_API_URL=',
      'APPLE_WEB_CHECK_GATEWAY_REGIONS=',
      'APPLE_WEB_CHECK_PROXY_SERVER 或 APPLE_WEB_CHECK_SING_BOX_API_URL',
      'APPLE_WEB_CHECK_GATEWAY_REGIONS',
      'Apple 节点订阅',
      '平台 OAuth refresh 证据',
      'platformOAuthRefreshEvidenceGateCheck',
      'platformOAuthRefreshEvidencePassed',
      'platformOAuthRefreshEvidenceSummary',
      'automationEvidenceChecks',
      'getEvidenceStatusCheckFromFullReadiness',
      'platform_oauth_refresh',
      'platform-oauth-refresh:smoke',
      '平台业务 API 证据',
      'platformBusinessApiEvidenceGateCheck',
      'platformBusinessApiEvidenceGatePassed',
      'platformBusinessApiEvidenceGateSummary',
      'platform_business_api',
      '待严格门禁',
      '详情已联调，待门禁',
      'requireFullCoverage=true',
      'T1706/full_auto',
      'npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json && npm run automation:evidence-status:strict',
      '当前配置生产证据',
      'runFullAutomationReadiness',
      'opsApi.runFullAutomationReadiness',
      'initializeSmokeInputTemplates',
      'opsApi.initializeFullAutomationSmokeInputs',
      '初始化 Smoke 模板',
      'runSmokeInputFillPlan',
      'opsApi.runFullAutomationSmokeInputsPlan',
      'smokeInputPlanRunning',
      'smokeInputPlanResult',
      '查看填写计划',
      'Smoke 输入填写计划',
      'runSmokeInputPreflight',
      'opsApi.runFullAutomationSmokeInputsCheck',
      'smokeInputCheckRunning',
      'smokeInputCheckResult',
      '运行 Smoke 预检',
      'Smoke 输入预检结果',
      'Smoke 输入填写计划下一步',
      'Smoke 输入预检下一步',
      'fullReadinessNextActions',
      '严格门禁下一步',
      'fullReadinessResult.value?.nextActions',
      'smokeInputPlanResult.nextActions',
      'smokeInputCheckResult.nextActions',
      '仍必须填真实值并跑真实 smoke',
      'loadLastFullAutomationReadinessResult',
      'saveLastFullAutomationReadinessResult',
      '运行严格门禁',
      '全自动严格门禁未通过，请查看结果输出',
      'fullReadinessResult.outputTail',
      'automationEvidenceChecks',
      'fullReadinessEvidenceChecks',
      '证据项',
      'smokeInputFillPlan',
      'fullReadinessSmokeInputFillPlan',
      'Smoke 输入目录',
      'item.smokeCommand',
      '运行：{{ item.smokeCommand }}',
      'Env 来源',
      'formatAutomationEnvSummary',
      'envPrecedence',
      'envFiles',
      'buildSmokeInputSetting',
      'smoke-input-dir',
      'production-setting__command',
      '命令：',
      'npm run automation:smoke-inputs:plan && npm run automation:smoke-inputs-check',
      'Smoke 待填字段',
      'getSmokeInputFillPlanLabel',
      'getSmokeInputFillPlanSummary',
      'smokeInputChecks',
      'fullReadinessSmokeInputChecks',
      'Smoke 输入预检',
      'appleWebRuntimeChecks',
      'fullReadinessAppleWebRuntimeChecks',
      'Apple 官网预检',
      'getEvidenceCheckTone',
      'CURRENT_SETTINGS_HASH',
      'scrollToCurrentSettingsIfRequested',
      'content-panel--focus-flash',
      'fullReadinessFailedSections',
      'fullReadinessRepairSteps',
      'fullReadinessAppleWebRuntimeChecks',
      'Apple 官网预检',
      '还没通过',
      '修复顺序',
      '上次严格门禁结果',
      'fullReadinessResultFromCurrentSession',
      '24 小时内保存',
      '24小时内上次通过',
      '不能证明当前配置仍然通过',
      '声明全自动前必须重新运行严格门禁',
      '旧配置证据不能算当前生产可用',
      'requestCount>0',
      'externalRequestSent=true',
      '不能证明订单、发货、退款业务 API 已全部接通',
      '不能宣称 unattended full automation',
      '不会伪造状态检测正常',
      '不会冒充 Apple 官网实时余额',
      '默认使用内置 Apple 余额 Worker 起点读取 Apple 官网页面',
      '显式禁用 Worker 时才退回系统余额快照参考并转人工',
      '默认使用内置 Apple 动作 Worker 起点',
      '对应 Apple 官方页面配方和本次任务确认字段',
      '内置默认动作 Worker 起点已启用',
      '入口存在不代表 Apple 页面动作已验收',
      '内置默认余额 Worker 起点已启用',
      '入口存在不代表 Apple 官网实时余额已验收'
    ],
    excludes: [
      '配置 APPLE_BALANCE_WORKER_COMMAND 后会调用外部真实余额执行器读取 Apple 官网页面',
      '未配置时只保留系统余额快照参考并转人工',
      '配置 APPLE_ACTION_WORKER_COMMAND 后会调用外部真实动作执行器',
      '充值、取消订阅、改手机号、改密保和续费检查会转人工，不会伪造执行成功。',
      '余额查询只保留系统快照参考并转人工，不会冒充 Apple 官网实时余额。'
    ]
  },
  {
    name: 'apple-automation-current-settings-entry-visible',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: ['当前设置', 'goCapabilityCurrentSettings', '/system/capabilities#current-settings']
  },
  {
    name: 'ops-monitor-current-settings-entry-visible',
    file: 'apps/admin/src/views/system/OpsMonitorView.vue',
    includes: [
      '当前设置',
      'goCapabilityCurrentSettings',
      '/system/capabilities#current-settings',
      'Env 来源',
      'formatAutomationEnvSummary',
      'envPrecedence',
      'envFiles',
      'Smoke 输入填写计划下一步',
      'Smoke 输入预检下一步',
      'fullReadinessNextActions',
      '严格门禁下一步',
      'fullReadinessResult.value?.nextActions',
      'smokeInputPlanResult.nextActions',
      'smokeInputCheckResult.nextActions'
    ]
  },
  {
    name: 'dashboard-closed-loop-status-does-not-claim-auto-delivery-ready',
    file: 'apps/admin/src/views/system/DashboardView.vue',
    includes: [
      '首页仪表盘 · 当前状态',
      '兑换码发货',
      '半自动可用',
      '外部自动发货',
      '需平台证据',
      '高风险 Apple 自动化',
      '待 Worker 证据',
      '单发货失败',
      '失败订单需要核对平台订单、兑换码锁定状态和外部回执',
      '发货失败，需核对外部回执或人工补发'
    ],
    excludes: ['兑换码自动发货', '单自动发货失败', '自动发货失败，需人工补发']
  },
  {
    name: 'admin-shell-brand-does-not-claim-auto-delivery',
    file: 'apps/admin/src/layouts/AdminLayout.vue',
    includes: ['代充业务控制台', 'ID · 半自动发货'],
    excludes: ['ID · 自动发货']
  },
  {
    name: 'launch-checklist-code-delivery-requires-manual-and-external-evidence',
    file: 'apps/api/src/maintenance/maintenance.service.ts',
    includes: [
      '兑换码半自动与外部发货验收',
      '需验收导入、去重、锁码、人工确认、防重复',
      '如启用外部发货，必须验收真实 HTTP 成功回执和售后补发证据'
    ],
    excludes: ['兑换码半自动发货端到端验收', '需验收导入、去重、锁码、发货、防重复和售后']
  },
  {
    name: 'launch-checklist-script-code-delivery-requires-manual-and-external-evidence',
    file: 'scripts/record-launch-checklist.mjs',
    includes: [
      '兑换码半自动与外部发货验收',
      '需验收导入、去重、锁码、人工确认、防重复',
      '如启用外部发货，必须验收真实 HTTP 成功回执和售后补发证据'
    ],
    excludes: ['兑换码半自动发货端到端验收', '需验收导入、去重、锁码、发货、防重复和售后']
  },
  {
    name: 'data-center-sensitive-export-backend-hard-gate',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'ForbiddenException',
      "const SENSITIVE_EXPORT_FEATURE_FLAG_KEY = 'sensitive_export';",
      'await this.assertSensitiveExportEnabled();',
      'job.containsSensitive',
      'dto.containsSensitive',
      'this.prisma.featureFlag.findUnique',
      'where: { key: SENSITIVE_EXPORT_FEATURE_FLAG_KEY }',
      'throw new ForbiddenException',
      '敏感字段导出开关未启用'
    ],
    minOccurrences: {
      'await this.assertSensitiveExportEnabled();': 3
    }
  },
  {
    name: 'data-center-sensitive-export-tests-exist',
    file: 'apps/api/src/data-center/data-center.service.spec.ts',
    includes: [
      'sensitiveExportFlag',
      'featureFlag',
      'findUnique: jest.fn().mockResolvedValue(sensitiveExportFlag)',
      'blocks sensitive export jobs when the sensitive export flag is disabled',
      'blocks sensitive export jobs when the sensitive export flag is missing',
      'blocks sensitive export download when the sensitive export flag is disabled',
      '敏感字段导出开关未启用',
      'expect(prisma.dataExportJob.create).not.toHaveBeenCalled()',
      'expect(prisma.dataExportJob.update).not.toHaveBeenCalled()'
    ]
  },
  {
    name: 'data-center-sensitive-export-admin-guard-visible',
    file: 'apps/admin/src/views/system/DataCenterView.vue',
    includes: [
      'useFeatureFlagStore',
      'const featureFlagStore = useFeatureFlagStore();',
      'canCreateSensitiveExport',
      "featureFlagStore.isFeatureEnabled('sensitive_export')",
      ':disabled="!canCreateSensitiveExport"',
      'sensitive_export 开关未启用，不能创建含敏感字段的导出任务',
      'loadEffectiveFeatureFlags({ force: true })'
    ]
  },
  {
    name: 'data-center-sensitive-export-boundary-documented',
    file: 'docs/API.md',
    includes: [
      '`containsSensitive=true`',
      '`feature_flags.sensitive_export`',
      '拒绝含敏感字段的导出和下载',
      '后端数据中心也会读取 `sensitive_export`',
      '后端读取的敏感业务开关按安全默认拒绝'
    ]
  },
  {
    name: 'data-center-sensitive-export-capability-matrix-visible',
    file: 'docs/FEATURE_CAPABILITY_MATRIX.md',
    includes: [
      '创建、执行或下载 `containsSensitive=true`',
      '`feature_flags.sensitive_export`',
      '拒绝含敏感字段导出和下载',
      '已接入 `sensitive_export` 控制敏感导出创建、执行和下载'
    ]
  },
  {
    name: 'official-price-catalog-does-not-auto-success',
    file: 'apps/api/src/apple-official-prices/apple-official-prices.service.ts',
    includes: [
      'const parsedPrice = this.extractProviderPlanPrice(plainText, plan, requestedCurrency);',
      'if (!parsedPrice) return null;',
      'manualRequiredCount = results.filter',
      'buildProviderCheckMessage'
    ],
    excludes: ['provider_catalog_fallback']
  },
  {
    name: 'official-price-catalog-boundary-documented',
    file: 'docs/API.md',
    includes: [
      '内置 provider 目录只用于生成采集来源、套餐别名和人工核对参考',
      '不能用目录价生成快照',
      '不能写 `success`',
      '不能自动同步业务价格'
    ]
  },
  {
    name: 'official-price-admin-check-result-does-not-fake-collected',
    file: 'apps/admin/src/views/apple/AppleServicesView.vue',
    includes: [
      'notifyOfficialSourceCheckResult',
      'notifyOfficialPriceBatchStarted',
      "result.status === 'manual_required'",
      'result.reviewCount > 0',
      'result.snapshotCount > 0',
      '没有生成新的官方价格快照或待确认变化',
      '未自动改业务价格',
      '手工价格对比已生成，等待人工确认；未自动同步业务价格',
      '已同步到系统 Apple ID 业务设置；不会同步 Apple 官网',
      '不能当作采集成功',
      '等待执行结果；完成前不代表已采集成功'
    ],
    excludes: [
      "ElMessage.success(result.message || '官方价格已采集')",
      "ElMessage.success(result.message || '官方价格对比已生成')",
      "ElMessage.success(batch.message || '官方价格采集批次已创建')",
      "ElMessage.success('已同步到 Apple ID 业务设置')"
    ]
  },
  {
    name: 'apple-service-price-config-save-does-not-fake-official-sync',
    file: 'apps/admin/src/views/apple/AppleServicesView.vue',
    includes: [
      'saveGlobalBalanceRule',
      'saveOfficialSource',
      'Apple ID 业务已保存；只更新本系统业务套餐和下单配置，不会同步 Apple 官网或触发官方价格采集',
      'Apple 余额价全局规则已保存；只影响系统报价计算，不会同步 Apple 官网或采集官方价格',
      '官方价格来源已保存；只是采集配置，未立即采集价格或同步业务价格',
      'appleServicesApi.updateBalancePriceRule',
      'appleOfficialPricesApi.createSource',
      'appleOfficialPricesApi.updateSource'
    ],
    excludes: [
      "ElMessage.success('Apple ID 业务已保存')",
      "ElMessage.success('Apple 余额价全局规则已保存')",
      "ElMessage.success('官方价格来源已保存')"
    ]
  },
  {
    name: 'apple-automation-official-price-approve-does-not-fake-apple-sync',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      '确认后只会同步本系统 Apple ID 业务设置里的官方价格和 Apple 余额价，不会同步 Apple 官网',
      '已同步到系统 Apple ID 业务设置；不会同步 Apple 官网',
      'appleOfficialPricesApi.approveReview'
    ],
    excludes: [
      "ElMessage.success('已同步到业务设置')",
      '确认后会同步 Apple ID 业务设置里的官方价格和 Apple 余额价'
    ]
  },
  {
    name: 'apple-web-gateway-current-settings-visible',
    file: 'apps/admin/src/views/system/OpsMonitorView.vue',
    includes: [
      '当前订阅',
      'subscriptionUrlMasked',
      '保存时间',
      'updatedAt',
      '上次同步',
      'lastSyncedAt',
      '同步状态',
      'appleGatewaySyncText',
      '使用边界',
      'appleGatewayBoundaryText',
      'lastSyncStatus',
      'lastSyncError',
      '上次同步失败',
      '未保存订阅',
      '订阅已保存，尚未同步出节点',
      '不能当作 Apple 官网 Worker 可用'
    ],
    excludes: ['ElMessage.success(nodeCount ? `${prefix}']
  },
  {
    name: 'ops-monitor-apple-worker-current-settings-visible',
    file: 'apps/admin/src/views/system/OpsMonitorView.vue',
    includes: [
      '官网 Worker 消费',
      'formatAppleWebWorkerConsumerSummary',
      '官网代理 / sing-box',
      'APPLE_WEB_CHECK_PROXY_SERVER=',
      'APPLE_WEB_CHECK_SING_BOX_API_URL=',
      'APPLE_WEB_CHECK_GATEWAY_REGIONS=',
      '官网配置指纹',
      'Apple 自动化证据门',
      '官网状态证据',
      '动作执行器',
      '动作生产证据',
      '余额执行器',
      '余额生产证据',
      '平台 OAuth refresh 证据',
      '平台业务 API 证据',
      '严格验收',
      'opsApi.appleWebRuntime()',
      'opsApi.appleActionRuntime()',
      'opsApi.appleBalanceRuntime()',
      'opsApi.platforms()',
      'opsApi.platformAuthorization',
      'appleAutomationEvidenceGatePassed',
      'platformOAuthRefreshEvidenceGatePassed',
      'platformOAuthRefreshEvidenceGateText',
      'fullReadinessEvidenceChecks',
      '证据项',
      'platformBusinessApiEvidenceGatePassed',
      'platformBusinessApiEvidenceGateCheck',
      'platformBusinessApiDetailCoveragePassed',
      'businessApiMissingRequiredOperations',
      'platformBusinessApiMissingRequiredOperationItems',
      'formatPlatformBusinessApiMissingRequiredOperations',
      '缺必需操作',
      '先补齐',
      'getEvidenceStatusCheckFromFullReadiness',
      'platform_oauth_refresh',
      'platform_business_api',
      '详情已联调，待门禁',
      '严格门禁通过',
      '不能宣称全自动可用',
      '不能证明订单/发货/退款 API 已接通',
      'formatWebProductionEvidence',
      'formatActionWorkerConfiguredStatus',
      'formatActionEvidenceCount',
      'formatBalanceWorkerConfiguredStatus',
      'formatBalanceEvidenceStatus',
      '已配置待验收',
      '证据齐全',
      '最终门禁',
      'automation:full-ready',
      '证据严格验收',
      'automation:evidence-status:strict',
      '全自动上线待办',
      'fullAutomationReadinessItems',
      '发布模式 full_auto',
      'Apple 官网 Worker / Playwright',
      'Apple 出口节点 / 代理',
      'Apple 动作执行器',
      'Apple 余额执行器',
      '平台订单 / 发货 / 退款 API 证据',
      'FIRST_RELEASE_MODE',
      '确认 APPLE_ACTION_WORKER_DISABLED 未开启',
      '确认 APPLE_BALANCE_WORKER_DISABLED 未开启',
      'externalRequestSent=true',
      'requireFullCoverage=true',
      '最终严格门禁',
      'full-automation-strict-gate',
      'npm run automation:full-ready',
      '只有该命令整体通过后，才能宣称 unattended full automation',
      'opsApi.runFullAutomationReadiness',
      'initializeSmokeInputTemplates',
      'opsApi.initializeFullAutomationSmokeInputs',
      '初始化 Smoke 模板',
      'runSmokeInputFillPlan',
      'opsApi.runFullAutomationSmokeInputsPlan',
      'smokeInputPlanRunning',
      'smokeInputPlanResult',
      '查看填写计划',
      'Smoke 输入填写计划',
      'runSmokeInputPreflight',
      'opsApi.runFullAutomationSmokeInputsCheck',
      'smokeInputCheckRunning',
      'smokeInputCheckResult',
      '运行 Smoke 预检',
      'Smoke 输入预检结果',
      '仍必须填真实值并跑真实 smoke',
      'loadLastFullAutomationReadinessResult',
      'saveLastFullAutomationReadinessResult',
      '运行严格门禁',
      'fullReadinessResult',
      '严格门禁结果',
      'fullReadinessFailedSections',
      'fullReadinessRepairSteps',
      'fullReadinessProductionDatabaseChecks',
      '生产库诊断',
      'smokeInputDefaultTargetDir',
      'Smoke 输入目录',
      'Smoke 下一步',
      'buildSmokeInputSetting',
      'smoke-input-dir',
      '未运行严格门禁',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR 或 /secure',
      'npm run automation:smoke-inputs:plan && npm run automation:smoke-inputs-check',
      'smokeInputFillPlan',
      'fullReadinessSmokeInputFillPlan',
      'Smoke 待填字段',
      'item.smokeCommand',
      '运行：{{ item.smokeCommand }}',
      'getSmokeInputFillPlanLabel',
      'getSmokeInputFillPlanSummary',
      'fullReadinessSmokeInputChecks',
      'Smoke 输入预检',
      'item.nextActions?.length',
      '还没通过',
      '修复顺序',
      'fullReadinessResultFromCurrentSession',
      '24小时内上次通过',
      '24 小时内保存',
      '不能证明当前配置仍然通过',
      '当前配置仍需重新运行确认'
    ],
    excludes: [
      "formatToggle(appleActionRuntime?.workerConfigured, '已配置', '未配置')",
      "formatToggle(appleBalanceRuntime?.workerConfigured, '已配置', '未配置')"
    ]
  },
  {
    name: 'ops-full-automation-readiness-route-is-fixed-readonly-script',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: [
      "@Post('automation/full-readiness/run')",
      'runFullAutomationReadiness',
      "@RequirePermissions('ops.worker_status.view')"
    ]
  },
  {
    name: 'ops-release-blockers-route-is-fixed-readonly-script',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: [
      "@Post('release/blockers/run')",
      'runReleaseBlockers',
      "@RequirePermissions('ops.overview.view')"
    ]
  },
  {
    name: 'ops-smoke-inputs-init-route-runs-fixed-safe-script',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: [
      "@Post('automation/smoke-inputs/init')",
      'initializeFullAutomationSmokeInputs',
      "@RequirePermissions('ops.worker_status.view')"
    ]
  },
  {
    name: 'ops-smoke-inputs-check-route-runs-fixed-readonly-script',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: [
      "@Post('automation/smoke-inputs/check')",
      'runFullAutomationSmokeInputsCheck',
      "@RequirePermissions('ops.worker_status.view')"
    ]
  },
  {
    name: 'ops-smoke-inputs-plan-route-runs-fixed-readonly-script',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: [
      "@Post('automation/smoke-inputs/plan')",
      'runFullAutomationSmokeInputsPlan',
      "@RequirePermissions('ops.worker_status.view')"
    ]
  },
  {
    name: 'ops-full-automation-readiness-service-runs-fixed-script',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'runFullAutomationReadiness',
      'scripts/full-automation-readiness.mjs',
      'executeFullAutomationReadinessCommand',
      'process.execPath',
      'FULL_AUTOMATION_READINESS_TIMEOUT_MS',
      'stdoutTail',
      'stderrTail',
      'outputTail',
      'automationEvidenceChecks',
      'productionDatabaseChecks',
      'appleWebRuntimeChecks',
      'smokeInputDefaultTargetDir',
      'smokeInputFillPlan',
      'smokeInputChecks',
      'nextActions',
      'failedSections',
      'repairSteps',
      "'--json'",
      'parseFullAutomationReadinessJsonOutput',
      'normalizeReadinessFailedSections',
      'normalizeReadinessRepairSteps',
      'normalizeAutomationEvidenceChecks',
      'parsed.productionDatabaseChecks',
      'parsed.envPrecedence',
      'parsed.envFiles',
      'parsed.nextActions',
      'normalizeFullAutomationEnvFileReports',
      'parsed.smokeInputDefaultTargetDir',
      'normalizeReadinessNullableString',
      'parsed.smokeInputFillPlan',
      'normalizeSmokeInputFillPlan',
      'parsed.smokeInputChecks',
      'normalizeSmokeInputChecks',
      'normalizeReadinessStringArray',
      'normalizeAppleWebRuntimeChecks',
      'parseFullAutomationReadinessOutput',
      'redactReadinessOutput'
    ]
  },
  {
    name: 'ops-release-blockers-service-runs-fixed-json-report',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'runReleaseBlockers',
      'scripts/release-blockers.mjs',
      'executeReleaseBlockersCommand',
      'RELEASE_BLOCKERS_TIMEOUT_MS',
      'ReleaseBlockersRunResponse',
      'parseReleaseBlockersJsonOutput',
      'normalizeReleaseBlockerReportItems',
      'normalizeReleaseBlockerCounts',
      'normalizeReleaseBlockerChecks',
      'parsed.nextActions',
      'parsed.repairSteps',
      'normalizeReadinessRepairSteps',
      'nextActions: parsedReport?.nextActions ?? []',
      'repairSteps: parsedReport?.repairSteps ?? []',
      'redactReadinessValue',
      "'--json'",
      "args: ['scripts/release-blockers.mjs', '--json']",
      'Release blockers report failed; review outputTail before treating launch as ready'
    ]
  },
  {
    name: 'ops-smoke-inputs-init-service-is-template-only',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'initializeFullAutomationSmokeInputs',
      'scripts/full-automation-smoke-inputs-init.mjs',
      'executeFullAutomationSmokeInputsInitCommand',
      'FULL_AUTOMATION_SMOKE_INPUTS_INIT_TIMEOUT_MS',
      'FullAutomationSmokeInputsInitResponse',
      'envPrecedence',
      'envFiles',
      'normalizeFullAutomationEnvFileReports',
      'validForSmoke',
      'Smoke input templates initialized or already existed; real values are still required',
      'ops.automation.smoke_inputs.init',
      'normalizeSmokeInputsInitResults',
      'parseFullAutomationSmokeInputsInitJsonOutput',
      'redactReadinessOutput'
    ]
  },
  {
    name: 'ops-smoke-inputs-check-service-is-readonly-preflight-only',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'runFullAutomationSmokeInputsCheck',
      'scripts/full-automation-smoke-inputs-check.mjs',
      'executeFullAutomationSmokeInputsCheckCommand',
      'FULL_AUTOMATION_SMOKE_INPUTS_CHECK_TIMEOUT_MS',
      'FullAutomationSmokeInputsCheckResponse',
      'envPrecedence',
      'envFiles',
      'normalizeFullAutomationEnvFileReports',
      'Smoke input preflight passed; real smoke commands and production evidence are still required',
      'Smoke input preflight failed; fill every listed file with real values before running smoke',
      'ops.automation.smoke_inputs.check',
      'normalizeSmokeInputCheckResults',
      'parseFullAutomationSmokeInputsCheckJsonOutput',
      'redactReadinessOutput'
    ]
  },
  {
    name: 'ops-smoke-inputs-plan-service-is-readonly-fill-plan-only',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'runFullAutomationSmokeInputsPlan',
      'scripts/full-automation-smoke-inputs-plan.mjs',
      'executeFullAutomationSmokeInputsPlanCommand',
      'FULL_AUTOMATION_SMOKE_INPUTS_PLAN_TIMEOUT_MS',
      'FullAutomationSmokeInputsPlanResponse',
      'envPrecedence',
      'envFiles',
      'normalizeFullAutomationEnvFileReports',
      'Smoke input fill plan has no missing or placeholder fields; real smoke evidence is still required',
      'Smoke input fill plan has missing, placeholder, or full_auto coverage items to complete',
      'ops.automation.smoke_inputs.plan',
      'normalizeSmokeInputFillPlan',
      'parseFullAutomationSmokeInputsPlanJsonOutput',
      'smokeCommand',
      'redactReadinessOutput'
    ]
  },
  {
    name: 'admin-full-automation-readiness-api-exists',
    file: 'apps/admin/src/api/system.ts',
    includes: [
      'runFullAutomationReadiness',
      'FullAutomationReadinessRunResult',
      "http.post('/ops/automation/full-readiness/run')",
      'runFullAutomationSmokeInputsPlan',
      'FullAutomationSmokeInputsPlanResult',
      "http.post('/ops/automation/smoke-inputs/plan')",
      'runFullAutomationSmokeInputsCheck',
      'FullAutomationSmokeInputsCheckResult',
      "http.post('/ops/automation/smoke-inputs/check')"
    ]
  },
  {
    name: 'admin-release-blockers-api-exists',
    file: 'apps/admin/src/api/system.ts',
    includes: [
      'runReleaseBlockers',
      'ReleaseBlockersRunResult',
      "http.post('/ops/release/blockers/run')"
    ]
  },
  {
    name: 'ops-release-blockers-test-redacts-and-does-not-audit',
    file: 'apps/api/src/ops/ops.service.spec.ts',
    includes: [
      'runs release blockers through a fixed read-only JSON report and redacts output',
      'executeReleaseBlockersCommand',
      'scripts/release-blockers.mjs',
      'secret-token',
      "expect(result.outputTail).not.toContain('secret-token')",
      'expect(result.blockers[0].status).toContain',
      'expect(auditLogsService.create).not.toHaveBeenCalled()'
    ]
  },
  {
    name: 'ops-smoke-inputs-check-test-redacts-and-audits',
    file: 'apps/api/src/ops/ops.service.spec.ts',
    includes: [
      'runs smoke input preflight through a fixed read-only script and audits failures',
      'executeFullAutomationSmokeInputsCheckCommand',
      'scripts/full-automation-smoke-inputs-check.mjs',
      'ops.automation.smoke_inputs.check',
      'secret-token',
      "expect(result.outputTail).not.toContain('secret-token')",
      'expect(result.envPrecedence).toBe',
      'expect(result.envFiles).toEqual',
      'checkCount: 2',
      'errorCount: 1',
      'normalCount: 1'
    ]
  },
  {
    name: 'ops-smoke-inputs-plan-test-redacts-and-audits',
    file: 'apps/api/src/ops/ops.service.spec.ts',
    includes: [
      'generates a redacted smoke input fill plan through a fixed read-only script',
      'executeFullAutomationSmokeInputsPlanCommand',
      'scripts/full-automation-smoke-inputs-plan.mjs',
      'ops.automation.smoke_inputs.plan',
      'secret-token',
      "expect(result.outputTail).not.toContain('secret-token')",
      'expect(result.envPrecedence).toBe',
      'expect(result.envFiles).toEqual',
      'smokeCommand',
      "npm run apple-status:real-smoke -- --input '/secure/apple-status-smoke.json?token=***'",
      'pendingCount: 1',
      'filledCandidateCount: 1'
    ]
  },
  {
    name: 'admin-full-automation-readiness-history-is-local-only',
    file: 'apps/admin/src/utils/fullAutomationReadinessHistory.ts',
    includes: [
      'window.localStorage.getItem',
      'window.localStorage.setItem',
      'window.localStorage.removeItem',
      'MAX_HISTORY_AGE_MS',
      'isFreshFullAutomationReadinessResult',
      '清理失败不影响页面继续按未运行处理',
      'FullAutomationReadinessRunResult',
      'isFullAutomationReadinessRunResult',
      'parseFailedSections',
      'parseRepairSteps',
      'parseStatusChecks',
      'parseSmokeInputFillPlan',
      'smokeCommand',
      'parseSmokeInputChecks',
      'parseEnvFiles',
      'envPrecedence',
      'envFiles'
    ],
    excludes: ['http.', 'fetch(', 'indexedDB', 'systemParameter']
  },
  {
    name: 'apple-automation-workbench-gateway-settings-visible',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      'gatewaySubscriptionSummaryText',
      'gatewaySubscriptionSyncText',
      '当前订阅',
      'subscriptionUrlMasked',
      'lastSyncStatus',
      'lastSyncError',
      '上次同步失败',
      '可用 / 总节点',
      '节点订阅已保存，但同步节点失败',
      '仍需 Apple Worker、出口门禁和生产官网成功证据',
      'loadGatewaySubscriptionStatus({ background: true })',
      '订阅已保存，尚未同步出节点'
    ],
    excludes: ['ElMessage.success(`节点订阅已同步']
  },
  {
    name: 'apple-automation-task-action-toast-follows-returned-status',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      'notifyAutomationTaskExecutionResult',
      "task.status === 'success'",
      "task.status === 'queued'",
      "task.status === 'running'",
      "task.status === 'waiting_manual_verify'",
      "task.status === 'failed'",
      "{ label: '证据成功', value: 'success' }",
      '个，证据成功',
      '任务已通过证据门禁完成；请在详情查看结果证据',
      '任务已重新入队，等待真实 Worker 执行，不代表官网动作成功',
      '任务处理中，等待真实 Worker 回写结果，不代表官网动作成功',
      '任务执行失败，未写成功'
    ],
    excludes: [
      "ElMessage.success('任务已执行')",
      "ElMessage.success('任务已完成并写入结果证据')",
      "ElMessage.success('任务已重新入队')",
      "{ label: '成功', value: 'success' }",
      '个，成功'
    ]
  },
  {
    name: 'apple-automation-manual-writeback-toast-does-not-fake-success',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      'notifyManualSuccessWriteback',
      '成功结果已回写，并已通过 Apple 官网证据校验',
      '结果已回写为成功；请在详情核对来源证据，非 Apple 官网动作不代表官网执行',
      '失败结果已回写；任务保持失败，未写成功',
      '任务已转人工验证；未执行或确认官网动作成功',
      '任务已取消；不会继续执行官网动作'
    ],
    excludes: [
      "ElMessage.success('结果已回写')",
      "ElMessage.success('成功结果已回写')",
      "ElMessage.success('失败结果已回写')",
      "ElMessage.success('任务已转人工验证')",
      "ElMessage.success('任务已取消')"
    ]
  },
  {
    name: 'apple-action-task-create-toast-does-not-fake-started',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      'notifyAutomationTaskCreationResults',
      "task.status === 'waiting_manual_verify'",
      "['pending', 'queued', 'running'].includes(task.status)",
      '等待真实 Worker',
      '已转人工',
      '完成前不代表官网动作成功',
      '点击后只创建任务，最终成功必须等真实 Worker 或人工官网证据回写',
      '筛选全部创建充值任务',
      '筛选全部创建取消任务',
      '创建维护任务',
      '筛选全部创建维护任务',
      '官方价格巡检批次已创建，等待执行结果；完成前不代表已采集成功',
      '已创建，等待真实 Worker 或人工反馈'
    ],
    excludes: [
      "ElMessage.success('处理已开始，结果会回到本页表格或人工处理区')",
      '已开始，结果会回到本页表格',
      '官方价格巡检已开始',
      '点开始后直接看结果表',
      '当前筛选全部充值',
      '当前筛选全部取消',
      '执行维护动作',
      '当前筛选全部维护'
    ]
  },
  {
    name: 'code-auto-delivery-mode-allowed',
    file: 'apps/api/src/code-services/code-services.service.ts',
    includes: ["value === 'auto'", 'return value satisfies CodeDeliveryMode'],
    excludes: ['Automatic code delivery is not connected yet', 'allowExistingAuto']
  },
  {
    name: 'code-auto-delivery-mode-requires-verified-adapter-evidence',
    file: 'apps/api/src/code-services/code-services.service.ts',
    includes: [
      'assertAutoDeliveryModeReady',
      'isVerifiedExternalDeliveryEvidenceLog',
      'getCodeExternalDeliveryEndpointBlockReason',
      'endpointBlockReason',
      'deliveryMode=auto must be enabled after platform mappings exist',
      'deliveryMode=auto requires verified external delivery evidence',
      "syncType: 'code_delivery_external'",
      'requestCount: { gt: 0 }',
      "status: 'success'",
      "metadata?.action === 'code_delivery_external'",
      'metadata.endpointConfigured === true',
      'metadata.requestBlockedBeforeHttp === false',
      "typeof metadata?.httpStatus === 'number'",
      'httpStatus >= 200',
      'httpStatus < 300'
    ]
  },
  {
    name: 'code-auto-delivery-enabled-in-admin',
    file: 'apps/admin/src/views/codes/CodeServicesView.vue',
    includes: [
      '自动外部发货',
      '来源平台真实外部发货接口',
      '真实 HTTP 2xx 成功回执日志',
      'isDeliveryModeOptionDisabled',
      '需先创建业务并配置映射',
      '平台映射已保存；它只用于订单识别和匹配，不代表外部发货 API 已接通',
      '自动外部发货已通过当前证据门禁保存，后续订单仍只在平台明确成功回执后确认发货',
      '当前为半自动发货，需人工确认后才会写已发货',
      '当前为手工发货，不会调用外部平台',
      "mode.value === 'semi_auto'",
      "mode === 'auto'"
    ],
    excludes: [
      '无人值守自动派单尚未接入',
      'Automatic code delivery is not connected yet',
      'return deliveryModeOptions.value[0]?.value',
      "ElMessage.success('平台映射已保存')",
      "ElMessage.success('兑换码业务已更新')",
      "ElMessage.success('兑换码业务已创建')"
    ]
  },
  {
    name: 'code-auto-delivery-real-adapter-trigger',
    file: 'apps/api/src/code-orders/code-orders.service.ts',
    includes: [
      "resolved.deliveryMode === 'auto'",
      'tryAutoExternalDeliveryAfterLock',
      'auto_delivery_after_lock',
      'deliverExternal',
      'recordAutoDeliveryDispatchFailure',
      'code_order.auto_delivery_failed'
    ]
  },
  {
    name: 'code-external-delivery-real-executor',
    file: 'apps/api/src/code-orders/code-orders.service.ts',
    includes: [
      'deliverExternal',
      'sendCodeExternalDelivery',
      'getCodeExternalDeliveryEndpointBlockReason',
      'placeholder_code_delivery_endpoint_url',
      'retryMaxAttempts',
      'rateLimitMaxPerMinute',
      'code_delivery_rate_limited',
      'reserveExternalDeliveryRateLimitSlot',
      'getCodeDeliveryRateLimitParameterKey',
      'pg_advisory_xact_lock',
      'requestAttempts',
      'recordExternalDeliveryFailure',
      "syncType: 'code_delivery_external'"
    ]
  },
  {
    name: 'code-external-delivery-shared-adapter-is-real-http',
    file: 'apps/api/src/common/platform-delivery-adapter.ts',
    includes: [
      'sendCodeExternalDelivery',
      'fetch(adapter.endpointUrl as string',
      'getCodeExternalDeliveryEndpointBlockReason',
      'getExternalDeliveryPayloadSuccessEvidence',
      'hasExternalDeliveryFailureSignal',
      'EXTERNAL_DELIVERY_FAILED_VALUES',
      'External delivery endpoint missing success evidence',
      'shouldRetryExternalDelivery',
      'EXTERNAL_CODE_DELIVERY_RATE_LIMIT_WINDOW_MS',
      'retryMaxAttempts',
      'attempts'
    ]
  },
  {
    name: 'code-external-delivery-route-exists',
    file: 'apps/api/src/code-orders/code-orders.controller.ts',
    includes: ["@Post(':id/deliver-external')", 'deliverExternal']
  },
  {
    name: 'code-order-manual-delivery-requires-explicit-confirmation',
    file: 'apps/api/src/code-orders/code-orders.service.ts',
    includes: [
      'confirmManualDelivery !== true',
      'Manual code delivery requires confirmManualDelivery=true',
      "'manual_operator_confirmation'",
      "'external_platform_success'",
      'externalRequestSent: options.externalRequestSent === true',
      'deliveryEvidenceNote'
    ]
  },
  {
    name: 'code-order-admin-manual-delivery-labels-boundary',
    file: 'apps/admin/src/views/codes/CodeOrdersView.vue',
    includes: [
      '系统不会在这里调用外部平台',
      '生成内容不会自动发给客户',
      '发货内容已生成并保存查看记录；未调用外部平台，也未确认发货',
      '确认已人工发出',
      'confirmManualDelivery: true',
      '后台人工确认：发货内容已线下发送或电子凭证渠道已实际发出',
      '已人工确认发货并保存记录；未调用外部平台',
      '外部平台返回成功回执，订单已写入已发货'
    ],
    excludes: [
      '发货内容已生成，查看记录已保存',
      '已确认发货并保存发货记录',
      '外部平台已确认发货，订单已写入已发货'
    ]
  },
  {
    name: 'code-delivery-failure-notification-is-external-auto-only',
    file: 'apps/api/src/code-orders/code-orders.service.ts',
    includes: [
      "eventCode: 'code.delivery.failed'",
      "title: '自动外部发货失败'",
      '自动外部发货失败，等待人工处理'
    ],
    excludes: ["title: '自动发货失败'", '自动发货失败，等待处理', '自动发货失败，等待人工处理']
  },
  {
    name: 'code-delivery-failure-seed-is-external-auto-only',
    file: 'apps/api/prisma/seed.ts',
    includes: ["['自动外部发货失败', 'code.delivery.failed', 'code', 'error']"],
    excludes: ["['自动发货失败', 'code.delivery.failed', 'code', 'error']"]
  },
  {
    name: 'code-delivery-test-cases-do-not-click-auto-delivery',
    file: 'docs/TEST_CASES.md',
    includes: [
      '再次点击外部发货或人工确认发货',
      '退款订单不能外部发货或人工确认发货',
      '点击外部发货或人工确认发货',
      '订单退款中，不能发货',
      '自动外部发货失败通知',
      '兑换码订单自动外部发货失败',
      '自动外部发货失败通知规则已启用'
    ],
    excludes: [
      '再次点击自动发货',
      '退款订单不能自动发货',
      '点击自动发货',
      '订单退款中，不能自动发货',
      '自动发货失败通知',
      '兑换码订单自动发货失败',
      '自动发货失败通知规则已启用'
    ]
  },
  {
    name: 'code-delivery-docs-say-external-auto-failure',
    file: 'docs/API.md',
    includes: ['自动外部发货失败转人工'],
    excludes: ['自动发货失败转人工']
  },
  {
    name: 'code-delivery-roadmap-says-external-auto-failure',
    file: 'docs/ROADMAP_TO_LAUNCH.md',
    includes: ['自动外部发货失败统一转人工', '自动外部发货失败'],
    excludes: ['自动发货失败统一转人工', '- 自动发货失败']
  },
  {
    name: 'code-order-manual-delivery-boundary-documented',
    file: 'docs/FEATURE_CAPABILITY_MATRIX.md',
    includes: [
      '确认发货',
      '半自动人工确认',
      '`POST /api/codes/orders/:id/deliver` 是人工确认发货入口',
      '`confirmManualDelivery=true`',
      '`completionSource=manual_operator_confirmation`',
      '`externalRequestSent=false`'
    ]
  },
  {
    name: 'source-platform-delivery-adapter-config-exists',
    file: 'apps/api/src/source-platforms/source-platforms.controller.ts',
    includes: ["@Get(':id/delivery-adapter')", "@Patch(':id/delivery-adapter')"]
  },
  {
    name: 'source-platform-catalog-save-does-not-fake-api-connected',
    file: 'apps/admin/src/views/common/SourcePlatformsView.vue',
    includes: [
      'savePlatform',
      '来源平台资料已保存；只更新本系统来源和手续费配置，不代表平台授权、订单、发货或退款 API 已接通',
      '业务已保存；只更新本系统 Apple ID 业务资料，不会同步 Apple 官网或触发官方价格采集',
      'sourcePlatformsApi.create',
      'sourcePlatformsApi.update',
      'appleServicesApi.update'
    ],
    excludes: ["ElMessage.success('来源平台已保存')", "ElMessage.success('业务已保存')"]
  },
  {
    name: 'source-platform-delivery-adapter-admin-warns-placeholder',
    file: 'apps/admin/src/views/common/SourcePlatformsView.vue',
    includes: [
      '半自动/手工可直接使用，auto 是有条件真自动',
      '真实外部发货接口',
      '真实 HTTP 2xx 成功回执日志',
      'example.com / example.net / example.org 只能作为草稿',
      '示例域名',
      '缺少明确成功字段',
      '最大请求次数',
      '重试间隔 ms',
      '每分钟最大发货数',
      '外部发货接口参数已保存；这不代表 auto 可用，仍需当前配置后的真实 HTTP 2xx 成功回执证据',
      '启用 auto 不等于外部发货能力已验收',
      '自动外部发货模式字典已保存；业务切换 auto 仍需平台映射、真实 Adapter 和当前 HTTP 2xx 成功回执证据',
      '自动外部发货模式字典已启用；这不代表外部平台发货已可用',
      '兑换码发货方式选项已保存；只更新发货/补发可选项，不会调用外部平台或确认发货',
      '兑换码发货方式选项已${actionLabel}；只更新发货/补发可选项，不会调用外部平台或确认发货',
      '兑换码业务发货模式字典已保存；只更新可选项，不会调用外部平台发货',
      '自动外部发货模式字典已停用；只隐藏 auto 可选项，不会取消历史发货记录',
      '兑换码业务发货模式字典已${actionLabel}；只更新可选项，不会调用外部平台发货'
    ],
    excludes: [
      '当前真实可用的是半自动和手工',
      "ElMessage.success('外部发货接口配置已保存')",
      "ElMessage.success('外部发货接口参数已保存')",
      '外部发货接口配置已保存；需真实 HTTP 2xx 成功回执后才算 auto 可用',
      "ElMessage.success('自动外部发货模式字典已保存')",
      '启用 auto 字典选项后外部平台发货已可用',
      "ElMessage.success('兑换码发货方式已保存')",
      'ElMessage.success(`兑换码发货方式已${actionLabel}`)',
      "ElMessage.success('兑换码业务发货模式已保存')",
      'ElMessage.success(`兑换码业务发货模式已${actionLabel}`)'
    ]
  },
  {
    name: 'admin-external-delivery-button-exists',
    file: 'apps/admin/src/views/codes/CodeOrdersView.vue',
    includes: [
      '外部发货',
      'deliverExternal(order)',
      'codeOrdersApi.deliverExternal',
      '请求前被拦截'
    ]
  },
  {
    name: 'code-after-sale-external-reissue-real-executor',
    file: 'apps/api/src/code-after-sales/code-after-sales.service.ts',
    includes: [
      'async deliverExternal',
      'sendCodeExternalDelivery',
      'getCodeExternalDeliveryEndpointBlockReason',
      "syncType: 'code_after_sale_reissue_external'",
      'requestBlockedBeforeHttp',
      'code_delivery_rate_limited',
      'reserveExternalDeliveryRateLimitSlot',
      'getCodeDeliveryRateLimitParameterKey',
      'pg_advisory_xact_lock',
      "deliveryStatus: 'failed'",
      "deliveryStatus: 'success'",
      'Only pending after-sales can be externally delivered',
      'After-sale must be reissued before external delivery'
    ]
  },
  {
    name: 'code-after-sale-manual-complete-requires-explicit-confirmation',
    file: 'apps/api/src/code-after-sales/code-after-sales.service.ts',
    includes: [
      'confirmManualDelivery !== true',
      'Manual after-sale completion requires confirmManualDelivery=true',
      "completionSource: 'manual_operator_confirmation'",
      'externalRequestSent: false',
      'deliveryEvidenceNote'
    ]
  },
  {
    name: 'code-after-sale-external-reissue-route-exists',
    file: 'apps/api/src/code-after-sales/code-after-sales.controller.ts',
    includes: [
      "@Post(':id/deliver-external')",
      'deliverExternal',
      "@Post(':id/complete')",
      'CompleteCodeAfterSaleDto'
    ]
  },
  {
    name: 'code-after-sale-admin-labels-external-and-manual-boundaries',
    file: 'apps/admin/src/views/codes/CodeAfterSalesView.vue',
    includes: [
      '半自动补发',
      '外部补发',
      'codeAfterSalesApi.deliverExternal',
      '通过证据门禁的外部发货接口真实补发',
      '生成补发内容',
      '人工确认完成',
      '确认已人工发出',
      'confirmManualDelivery: true',
      '售后单已创建；尚未生成补发内容，也未调用外部平台',
      '补发内容已生成并锁定新码',
      '尚未外部补发，也未人工确认完成',
      '外部平台返回补发成功回执，售后单已完成',
      '售后单已人工确认完成并保存记录；未调用外部平台'
    ],
    excludes: [
      '可人工确认，也可调用已配置的外部发货接口真实补发',
      '可外部补发或人工确认完成',
      '外部平台补发成功，售后单已完成',
      "ElMessage.success('售后单已创建')",
      'ElMessage.success(\n      `已生成补发内容并锁定新码',
      "ElMessage.success('售后单已人工确认完成')"
    ]
  },
  {
    name: 'maintenance-feature-flag-examples-do-not-claim-auto-delivery',
    file: 'apps/admin/src/views/system/MaintenanceView.vue',
    includes: ['兑换码外部发货门禁', 'Apple ID 自动化与人工任务'],
    excludes: ['可以填兑换码自动发货、Apple ID 自动化任务']
  },
  {
    name: 'message-template-examples-do-not-claim-auto-delivery',
    file: 'apps/admin/src/views/common/MessageTemplatesView.vue',
    includes: [
      '兑换码半自动发货内容模板',
      '外部发货成功回执模板',
      '发货模板已保存；只影响后续生成发货内容，不会自动发送给客户或平台',
      '删除后半自动发货内容生成、外部发货回执和售后补发不能再选择这个模板'
    ],
    excludes: [
      '兑换码自动发货模板',
      "ElMessage.success('发货模板已保存')",
      '删除后自动发货和售后补发不能再选择这个模板'
    ]
  },
  {
    name: 'code-after-sale-boundary-documented',
    file: 'docs/FEATURE_CAPABILITY_MATRIX.md',
    includes: [
      '售后补发',
      '真实外部补发 + 人工兜底',
      '`reissue` 仍只是选择新兑换码、生成补发内容并写待确认发货日志',
      '`deliver-external` 会复用来源平台真实发货 Adapter',
      '示例 URL 和平台限流都会在解密完整兑换码和发起请求前被拦截',
      '`complete` 是线下已发出后的人工兜底',
      '`confirmManualDelivery=true`',
      '`externalRequestSent=false`'
    ]
  },
  {
    name: 'manual-success-blocked-by-api',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'assertManualStatusDoesNotClaimSuccess',
      'success must be written by a real executor'
    ],
    minOccurrences: {
      assertManualStatusDoesNotClaimSuccess: 7
    }
  },
  {
    name: 'data-center-create-jobs-pending-only',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'parseInitialJobStatus',
      'must be created as pending; success must be written by a real executor',
      "status: this.parseInitialJobStatus(dto.status, 'backup job')",
      "status: this.parseInitialJobStatus(dto.status, 'restore job')",
      "status: this.parseInitialJobStatus(dto.status, 'import job')",
      "status: this.parseInitialJobStatus(dto.status, 'export job')",
      "status: this.parseInitialJobStatus(dto.status, 'cleanup job')",
      "status: this.parseInitialJobStatus(dto.status, 'duplicate merge job')"
    ]
  },
  {
    name: 'data-center-admin-create-jobs-does-not-claim-executed',
    file: 'apps/admin/src/views/system/DataCenterView.vue',
    includes: [
      '备份任务已创建，等待执行备份脚本；创建任务本身不会生成备份文件',
      '恢复演练任务已创建，等待执行演练；创建任务本身不会恢复任何数据',
      '导入任务已创建，等待执行导入器；创建任务本身不会写入业务数据',
      '导出任务已创建，等待执行导出器；创建任务本身不会生成导出文件',
      '数据清理任务已创建，等待执行清理器；创建任务本身不会删除数据',
      '重复合并任务已创建，等待执行合并器；创建任务本身不会合并业务数据'
    ],
    excludes: [
      "ElMessage.success('备份任务已创建')",
      "ElMessage.success('恢复演练任务已创建')",
      "ElMessage.success('导入任务已创建')",
      "ElMessage.success('导出任务已创建')",
      "ElMessage.success('数据清理任务已创建')",
      "ElMessage.success('重复合并任务已创建')"
    ]
  },
  {
    name: 'data-center-dictionary-and-parameter-save-does-not-fake-effect',
    file: 'apps/admin/src/views/system/DataCenterView.vue',
    includes: [
      '只有读取该分组和编码的业务代码才会生效',
      '只有业务代码读取该分组时才会生效',
      '只影响已接入该分组的下拉或规则',
      '数据字典已保存；只更新可选项配置，只有读取该分组的业务代码才会生效',
      '是否生效取决于业务代码是否读取该 Key',
      '不会让未接入读取逻辑的模块自动生效',
      '系统参数已保存；只有读取该 Key 的业务代码才会生效'
    ],
    excludes: ["ElMessage.success('数据字典已保存')", "ElMessage.success('系统参数已保存')"]
  },
  {
    name: 'data-center-no-manual-success-buttons',
    file: 'apps/admin/src/views/system/DataCenterView.vue',
    includes: [
      '人工改状态只更新台账，真实成功只能由执行器写入',
      '人工改为运行中',
      '人工改为失败',
      '备份任务台账状态已更新；未执行备份脚本，成功仍只能由执行器写入',
      '任务台账状态已更新；未执行任务，成功仍只能由执行器写入'
    ],
    excludes: [
      "markBackup(row, 'success')",
      "markRestore(row.id, 'success')",
      "markImport(row.id, 'success')",
      "markExport(row.id, 'success')",
      "markCleanup(row.id, 'success')",
      "markDuplicate(row.id, 'success')",
      '人工标记成功',
      '人工标记运行',
      '人工标记失败',
      "ElMessage.success('备份任务状态已更新')",
      "ElMessage.success('任务状态已更新')"
    ]
  },
  {
    name: 'data-center-restore-is-labeled-as-drill',
    file: 'apps/admin/src/views/system/DataCenterView.vue',
    includes: [
      '创建恢复演练',
      '恢复演练任务',
      '演练范围',
      '只把备份恢复到临时库验证，不覆盖当前业务库',
      '不覆盖当前业务库或生产数据',
      '恢复演练已通过，未覆盖生产数据',
      "filenamePrefix: 'data-restore-drill-jobs'",
      "label: '恢复演练任务'"
    ],
    excludes: [
      '创建恢复任务',
      '>创建恢复</AppButton>',
      '恢复任务已创建',
      "title: '恢复任务'",
      "label: '恢复任务'",
      '加载恢复任务失败',
      '保存恢复任务视图',
      '恢复任务常用视图'
    ]
  },
  {
    name: 'data-center-restore-execute-is-drill-script-only',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'RESTORE_DRILL_CONFIRM_PREFIX',
      'CONFIRM_RESTORE_DRILL',
      'executeRestoreDrillScript',
      'scripts/verify-postgres-restore.sh',
      'data.restore.execute.success'
    ]
  },
  {
    name: 'data-center-restore-drill-boundary-documented',
    file: 'docs/API.md',
    includes: [
      '第一版执行“恢复演练”',
      '恢复到临时数据库验证，不覆盖当前业务库',
      '恢复演练任务必须关联存在 `storagePath` 的备份任务',
      'CONFIRM_RESTORE_DRILL'
    ]
  },
  {
    name: 'recycle-bin-restore-restores-business-object',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'restoreRecycleBinBusinessObject',
      'Recycle bin record is missing objectId',
      'Recycle bin restore is not implemented for object type',
      'data: { deletedAt: null, updatedByUserId: operator?.id }'
    ]
  },
  {
    name: 'recycle-bin-admin-does-not-claim-manual-only-restore',
    file: 'apps/admin/src/views/system/DataCenterView.vue',
    includes: ['业务对象已恢复，回收站记录已写入恢复时间', '已恢复', '未恢复'],
    excludes: [
      '回收站记录已标记处理；未恢复原业务数据',
      '当前“标记处理”不恢复原业务数据',
      '当前只支持标记处理和清理记录，不恢复原业务数据'
    ]
  },
  {
    name: 'cleanup-has-real-recycle-bin-executor',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'executeCleanupJob',
      'executeRecycleBinCleanup',
      'Only restored recycle bin, expired active session, old cron job log, read notification log, old platform sync log, old error log, expired data import file, and expired data export cleanup execution are supported',
      'data.cleanup.execute.success',
      'restoredAt: { not: null }'
    ]
  },
  {
    name: 'cleanup-has-real-active-session-executor',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'executeExpiredActiveSessionCleanup',
      'activeSession.deleteMany',
      'Active session cleanup can only purge expired sessions',
      "module: 'active_sessions'",
      'expiresAt: { lt: now }'
    ]
  },
  {
    name: 'cleanup-has-real-cron-job-log-executor',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'executeOldCronJobLogCleanup',
      'cronJobLog.deleteMany',
      'Cron job log cleanup can only purge old logs',
      "module: 'cron_job_logs'",
      'createdAt: { lt: cutoff }',
      'retentionDays must be an integer between 180 and 3650'
    ]
  },
  {
    name: 'cleanup-has-real-notification-log-executor',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'executeReadNotificationLogCleanup',
      'notificationLog.deleteMany',
      'Notification log cleanup can only purge read notifications',
      "module: 'notification_logs'",
      'readAt: {',
      'retentionDays must be an integer between 30 and 3650'
    ]
  },
  {
    name: 'cleanup-has-real-platform-sync-log-executor',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'executeOldPlatformSyncLogCleanup',
      'platformSyncLog.deleteMany',
      'Platform sync log cleanup can only purge old logs',
      "module: 'platform_sync_logs'",
      'createdAt: { lt: cutoff }',
      'retentionDays must be an integer between 180 and 3650'
    ]
  },
  {
    name: 'cleanup-has-real-error-log-executor',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'executeOldErrorLogCleanup',
      'errorLog.deleteMany',
      'Error log cleanup can only purge old logs',
      "module: 'error_logs'",
      'occurredAt: { lt: cutoff }',
      'retentionDays must be an integer between 180 and 3650'
    ]
  },
  {
    name: 'cleanup-has-real-expired-import-file-executor',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'executeExpiredDataImportFileCleanup',
      'dataImportJob.findMany',
      'dataImportJob.updateMany',
      'Data import file cleanup can only purge finished import files',
      "module: 'data_import_files'",
      'resolveImportErrorReportPath'
    ]
  },
  {
    name: 'cleanup-has-real-expired-export-executor',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'executeExpiredDataExportCleanup',
      'dataExportJob.findMany',
      'dataExportJob.updateMany',
      'Data export cleanup can only purge expired export files',
      "module: 'data_exports'",
      'downloadExpiresAt: {'
    ]
  },
  {
    name: 'cleanup-execute-route-exists',
    file: 'apps/api/src/data-center/data-center.controller.ts',
    includes: ["@Post('cleanup-jobs/:id/execute')", 'executeCleanupJob']
  },
  {
    name: 'cleanup-preview-route-exists',
    file: 'apps/api/src/data-center/data-center.controller.ts',
    includes: ["@Get('cleanup-jobs/:id/preview')", 'previewCleanupJob']
  },
  {
    name: 'cleanup-has-readonly-impact-preview',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'previewCleanupJob',
      'previewCleanupExecutor',
      'estimatedAffectedCount',
      'recycleBinRecord.count',
      'activeSession.count',
      'cronJobLog.count',
      'notificationLog.count',
      'platformSyncLog.count',
      'errorLog.count',
      'dataImportJob.count',
      'dataExportJob.count',
      'Only restored recycle bin, expired active session, old cron job log, read notification log, old platform sync log, old error log, expired data import file, and expired data export cleanup preview is supported'
    ]
  },
  {
    name: 'cleanup-create-rejects-unsupported-modules',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'normalizeSupportedCleanupModule',
      'Only restored recycle bin, expired active session, old cron job log, read notification log, old platform sync log, old error log, expired data import file, and expired data export cleanup jobs can be created',
      'const module = this.normalizeSupportedCleanupModule(dto.module);'
    ]
  },
  {
    name: 'cleanup-admin-execute-button-exists',
    file: 'apps/admin/src/views/system/DataCenterView.vue',
    includes: [
      '执行清理',
      'executeCleanup(row)',
      'executeCleanupJob(row.id)',
      '预览影响',
      'previewCleanup(row)',
      'previewCleanupJob(row.id)',
      '过期登录会话',
      'active_sessions',
      'expiredOnly: true',
      '旧定时任务日志',
      'cron_job_logs',
      '已读通知日志',
      'notification_logs',
      'readOnly: true',
      '旧平台接口日志',
      'platform_sync_logs',
      '旧错误日志',
      'error_logs',
      'oldOnly: true',
      '过期导入文件',
      'data_import_files',
      'finishedOnly: true',
      '过期导出文件',
      'data_exports',
      'deleteFiles: true'
    ]
  },
  {
    name: 'duplicate-merge-has-real-customer-executor',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'executeDuplicateMergeJob',
      'executeCustomerDuplicateMerge',
      'Only customer duplicate merge execution is supported',
      'data.duplicate_merge.execute.success',
      'softDeletedCustomers'
    ]
  },
  {
    name: 'duplicate-merge-create-rejects-unsupported-modules',
    file: 'apps/api/src/data-center/data-center.service.ts',
    includes: [
      'normalizeSupportedDuplicateMergeModule',
      'Only customer duplicate merge jobs can be created',
      'normalizeDuplicateMergeCustomerIds',
      'const module = this.normalizeSupportedDuplicateMergeModule(dto.module);'
    ]
  },
  {
    name: 'duplicate-merge-execute-route-exists',
    file: 'apps/api/src/data-center/data-center.controller.ts',
    includes: ["@Post('duplicate-merge-jobs/:id/execute')", 'executeDuplicateMergeJob']
  },
  {
    name: 'duplicate-merge-admin-execute-button-exists',
    file: 'apps/admin/src/views/system/DataCenterView.vue',
    includes: ['执行合并', 'executeDuplicate(row)', 'executeDuplicateMergeJob(row.id)']
  },
  {
    name: 'duplicate-merge-admin-only-customer-module',
    file: 'apps/admin/src/views/system/DataCenterView.vue',
    includes: [
      'duplicateMergeModuleOptions',
      "{ label: '客户', value: 'customers' }",
      '<el-select v-model="duplicateForm.module"',
      '客户合并会迁移客户关联的 Apple 业务记录',
      '请填写主客户 ID',
      '请填写至少一个重复客户 ID'
    ],
    excludes: [
      '<el-input v-model="duplicateForm.module"',
      "module: 'common'",
      '其他模块只会作为任务台账'
    ]
  },
  {
    name: 'duplicate-merge-capability-matrix-is-partial-real',
    file: 'apps/admin/src/views/system/CapabilityMatrixView.vue',
    includes: [
      "id: 'data-clean-merge'",
      "status: 'partial'",
      '过期登录会话',
      '已读通知日志',
      '支持只读影响预览和真实执行',
      '重复客户合并会事务迁移客户关联并软删除重复客户',
      '未接入执行器的清理/合并模块会在创建阶段拒绝'
    ],
    excludes: ['其他清理类型仍只创建任务和记录状态']
  },
  {
    name: 'maintenance-mode-router-guard-exists',
    file: 'apps/admin/src/router/index.ts',
    includes: [
      'MAINTENANCE_MODE_ROUTE',
      'maintenanceApi',
      '.getPublicMode()',
      'shouldRedirectToMaintenanceMode',
      'router.beforeEach',
      'return MAINTENANCE_MODE_ROUTE'
    ]
  },
  {
    name: 'maintenance-public-mode-route-exists',
    file: 'apps/api/src/maintenance/maintenance.controller.ts',
    includes: ['@Public()', "@Get('mode/public')", 'getPublicMode']
  },
  {
    name: 'maintenance-active-announcements-route-exists',
    file: 'apps/api/src/maintenance/maintenance.controller.ts',
    includes: ["@Get('announcements/active')", 'listActiveAnnouncements']
  },
  {
    name: 'maintenance-active-announcements-filtered',
    file: 'apps/api/src/maintenance/maintenance.service.ts',
    includes: [
      'async listActiveAnnouncements()',
      'enabled: true',
      'deletedAt: null',
      'startAt: {',
      'lte: now',
      'endAt: {',
      'gte: now',
      'take: 5',
      'toAnnouncementResponse'
    ]
  },
  {
    name: 'maintenance-active-announcements-admin-banner-visible',
    file: 'apps/admin/src/layouts/AdminLayout.vue',
    includes: [
      'activeAnnouncements',
      'maintenanceApi.listActiveAnnouncements',
      'global-announcements',
      'global-announcement',
      'onRealtimeQueryInvalidated',
      'maintenance-announcements',
      'ACTIVE_ANNOUNCEMENT_REFRESH_MS'
    ]
  },
  {
    name: 'maintenance-active-announcements-boundary-documented',
    file: 'docs/API.md',
    includes: [
      'GET /api/maintenance/announcements/active',
      '后台全局公告带',
      '不等于客户前台网站公告'
    ]
  },
  {
    name: 'feature-flag-effective-route-exists',
    file: 'apps/api/src/maintenance/maintenance.controller.ts',
    includes: ["@Get('feature-flags/effective')", 'listEffectiveFeatureFlags']
  },
  {
    name: 'feature-flag-effective-snapshot-exists',
    file: 'apps/api/src/maintenance/maintenance.service.ts',
    includes: [
      'listEffectiveFeatureFlags',
      'deletedAt: null',
      'select: {',
      'key: true',
      'enabled: true',
      'config: true',
      'updatedAt: true',
      "orderBy: { key: 'asc' }"
    ]
  },
  {
    name: 'feature-flag-admin-store-exists',
    file: 'apps/admin/src/stores/featureFlags.ts',
    includes: [
      'useFeatureFlagStore',
      'maintenanceApi.listEffectiveFeatureFlags',
      'isFeatureEnabled',
      'flag ? flag.enabled : true',
      'EFFECTIVE_FEATURE_FLAGS_STORAGE_KEY'
    ]
  },
  {
    name: 'feature-flag-router-guard-exists',
    file: 'apps/admin/src/router/index.ts',
    includes: [
      'getModuleFeatureFlagKey',
      'featureFlagKey: getModuleFeatureFlagKey(module)',
      'isRouteDisabledByFeatureFlag',
      'useFeatureFlagStore',
      'loadEffectiveFeatureFlags',
      'return !featureFlagStore.isFeatureEnabled(featureFlagKey)',
      "return '/403'"
    ]
  },
  {
    name: 'feature-flag-admin-layout-menu-filter-exists',
    file: 'apps/admin/src/layouts/AdminLayout.vue',
    includes: [
      'useFeatureFlagStore',
      'getModuleFeatureFlagKey',
      'canAccessFeatureFlag',
      'featureFlagStore.isFeatureEnabled',
      'maintenance-feature-flags',
      'loadEffectiveFeatureFlags',
      'redirectIfCurrentRouteFeatureDisabled'
    ]
  },
  {
    name: 'feature-flag-apple-automation-module-gated',
    file: 'apps/admin/src/config/modules.ts',
    includes: [
      'featureFlagKey?: string',
      'getModuleFeatureFlagKey',
      "key: 'apple-automation'",
      "featureFlagKey: 'apple_automation_worker'"
    ]
  },
  {
    name: 'maintenance-and-feature-flag-boundary-visible',
    file: 'apps/admin/src/views/system/MaintenanceView.vue',
    includes: [
      '开关配置',
      '只有已接入对应 key 的业务代码才会读取',
      '不代表未接入业务代码的模块会自动被拦截',
      '功能开关配置已保存；只代表运行时配置已更新，未接入业务代码的模块不会自动生效',
      '功能开关配置已启用；只代表运行时配置已开启，具体业务仍以已接入的路由守卫/按钮门禁为准',
      '功能开关配置已停用；已接入的业务入口会按运行时配置拦截',
      '维护模式开启后，普通用户将被限制访问',
      '维护模式已保存；当前作用于后台前端路由守卫，不等同于 Nginx/CDN/API 网关级拦截',
      '菜单运行时配置',
      'AdminLayout 会读取并应用',
      'hiddenModules',
      '系统配置入口会保留',
      '主题运行时配置',
      'primaryColor',
      '颜色只接受 #RRGGBB',
      '后台菜单会按运行时配置刷新',
      '后台主题会按运行时配置刷新'
    ],
    excludes: [
      '新增功能开关后可在这里控制模块启停',
      '管理功能启停和灰度配置',
      '当前后台菜单仍使用代码内置配置',
      '当前后台主题仍使用前端样式文件',
      '接入读取逻辑后才会影响后台菜单',
      '接入读取逻辑后才会影响后台主题',
      "ElMessage.success('功能开关配置已保存')",
      "ElMessage.success('功能开关已保存')",
      "ElMessage.success('维护模式已保存')",
      "'功能开关配置已启用' : '功能开关配置已停用'",
      "'功能开关已启用' : '功能开关已停用'"
    ]
  },
  {
    name: 'maintenance-version-and-parameter-save-does-not-fake-deploy-or-effect',
    file: 'apps/admin/src/views/system/MaintenanceView.vue',
    includes: [
      '版本记录已登记；只更新发布台账，不会触发代码部署或回滚',
      '登记本次发布或变更的版本编号；这是发布台账，不会触发代码部署。',
      '标记这个版本记录当前处于草稿、已发布还是废弃，不会自动部署或回滚代码。',
      '系统参数已保存；只有读取该 key 的业务代码才会生效',
      '只有明确读取该 key 的业务代码才会生效。',
      '不会让未接入读取逻辑的模块自动生效。'
    ],
    excludes: ["ElMessage.success('版本已登记')", "ElMessage.success('系统参数已保存')"]
  },
  {
    name: 'maintenance-runtime-config-store-exists',
    file: 'apps/admin/src/stores/maintenanceConfig.ts',
    includes: [
      'useMaintenanceConfigStore',
      'maintenanceApi.getMenuConfig',
      'maintenanceApi.getThemeConfig',
      'hiddenModules',
      'pinnedModules',
      'sectionOrder',
      'moduleOrder',
      'SAFE_MENU_MODULE_KEYS',
      'themeClassNames',
      'themeStyle',
      'normalizeHexColor',
      'RUNTIME_CONFIG_STORAGE_KEY'
    ]
  },
  {
    name: 'maintenance-runtime-config-is-readable-by-authenticated-layouts',
    file: 'apps/api/src/maintenance/maintenance.controller.ts',
    includes: [
      "@Get('menu-config')\n  @RequirePermissions()\n  getMenuConfig()",
      "@Patch('menu-config')\n  @RequirePermissions('maintenance.menu_config.manage')",
      "@Get('theme-config')\n  @RequirePermissions()\n  getThemeConfig()",
      "@Patch('theme-config')\n  @RequirePermissions('maintenance.theme_config.manage')"
    ]
  },
  {
    name: 'maintenance-menu-theme-runtime-applied-in-admin-layout',
    file: 'apps/admin/src/layouts/AdminLayout.vue',
    includes: [
      'useMaintenanceConfigStore',
      ':class="appShellClasses"',
      ':style="appShellStyle"',
      'maintenanceConfigStore.isMenuSectionHidden',
      'maintenanceConfigStore.isMenuModuleHidden',
      'orderMenuSections',
      'orderMenuItems',
      'shouldShowNavigationBadges',
      'maintenance-menu-config',
      'maintenance-theme-config',
      'loadRuntimeMaintenanceConfig',
      'redirectIfCurrentRouteHiddenByMenuConfig'
    ]
  },
  {
    name: 'maintenance-theme-runtime-css-exists',
    file: 'apps/admin/src/styles/main.css',
    includes: [
      '.app-shell--density-compact',
      '.app-shell--density-spacious',
      '.app-shell--light-sidebar .app-sidebar',
      '.app-shell--table-stripe .el-table__body tr:nth-child(even)'
    ]
  },
  {
    name: 'maintenance-and-feature-flag-boundary-documented',
    file: 'docs/API.md',
    includes: [
      'GET /api/maintenance/mode/public',
      'GET /api/maintenance/feature-flags/effective',
      'router.beforeEach',
      '只作用于后台前端路由',
      '不等同于外层 Nginx/CDN/API 网关级维护拦截',
      '功能开关当前是真实保存、查询和审计的配置库',
      '已声明 `featureFlagKey`',
      '未接入 `featureFlagKey`',
      '菜单配置和主题配置当前会被 AdminLayout 运行时读取并应用',
      '`hiddenModules`',
      '`tableStripe`',
      '颜色只接受 `#RRGGBB`'
    ],
    excludes: ['只保存维护配置并提供后台管理入口', '保存配置不会自动隐藏、重排菜单或切换主题']
  },
  {
    name: 'maintenance-menu-theme-capability-matrix-is-partial-real',
    file: 'docs/FEATURE_CAPABILITY_MATRIX.md',
    includes: [
      '| 菜单/主题配置库 | 部分真实 |',
      '由 AdminLayout 运行时读取后应用',
      '后台菜单、全局搜索、工作区页签和当前页面落点',
      '根容器 class 和 CSS 变量',
      '非法颜色或接口失败会回退默认主题'
    ]
  },
  {
    name: 'platform-check-labeled-as-config-check',
    file: 'docs/API.md',
    includes: [
      '配置检查结果',
      '配置 `apiPingUrl` 后会真实请求外部平台 API',
      '`requestCount=0`、`authorization_config`、`oauth_start`、`oauth_callback`、`oauth_token_exchange`、`oauth_token_refresh` 和 `reauthorize` 不计入调用次数',
      'OAuth token exchange / refresh 成功只作为授权有效期和刷新证据展示，不会点亮平台业务 API 已接通',
      '`file-storage` 和 `automation-service` 的配置检查属于本系统内部组件检查',
      '只有组件状态为 `normal` 时日志才写 `success`'
    ]
  },
  {
    name: 'platform-status-does-not-count-auth-config-as-api-evidence',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'isPlatformExecutionEvidenceLog',
      'localOnlyActions',
      "'authorization_config'",
      "'oauth_start'",
      "'oauth_callback'",
      "'oauth_token_exchange'",
      "'oauth_token_refresh'",
      "'reauthorize'",
      'log.requestCount <= 0',
      'request_count > 0',
      "sync_type <> 'authorization_config'",
      "sync_type <> 'oauth_start'",
      "sync_type <> 'oauth_callback'",
      "sync_type <> 'oauth_token_exchange'",
      "sync_type <> 'oauth_token_refresh'",
      "sync_type <> 'reauthorize'",
      "COALESCE(metadata->>'action', '') <> 'authorization_config'",
      "COALESCE(metadata->>'action', '') <> 'oauth_start'",
      "COALESCE(metadata->>'action', '') <> 'oauth_callback'",
      "COALESCE(metadata->>'action', '') <> 'oauth_token_exchange'",
      "COALESCE(metadata->>'action', '') <> 'oauth_token_refresh'",
      "COALESCE(metadata->>'action', '') <> 'reauthorize'",
      '最近只保存了平台配置，尚未执行真实平台 Ping 或业务 API',
      '已配置真实平台 Ping URL；平台列表不会自动请求外部平台',
      '已保存授权参数，但未配置 Ping URL 或业务 API Adapter',
      'internal_component_check',
      "component: 'automation-service'",
      'externalRequestSent: false',
      "worker.status === 'normal' ? 'success' : 'failed'",
      'requestCount: 0'
    ],
    excludes: ['已保存授权配置，但未配置 Ping URL 或业务 API Adapter']
  },
  {
    name: 'platform-api-ping-without-url-is-authorization-params-only',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      '真实平台 Ping URL 未配置；当前只能保存授权参数',
      '不能证明订单、发货或退款 API 已接通',
      "reason: 'api_ping_url_not_configured'",
      'externalRequestSent: false',
      'requestCount: 0'
    ],
    excludes: ['真实平台 Ping URL 未配置；当前只能保存授权配置']
  },
  {
    name: 'platform-status-admin-check-result-does-not-fake-api-connected',
    file: 'apps/admin/src/views/system/PlatformStatusView.vue',
    includes: [
      'notifyPlatformConnectionCheckResult',
      'notifyPlatformConnectionBatchResult',
      'isPlatformCheckExternalRequestSent',
      'log.requestCount > 0',
      'log.metadata?.externalRequestSent === true',
      "authorizationConfig.configured ? 'blue' : 'orange'",
      '已保存配置',
      '用于配置检查或业务 API 联调前的真实 Ping',
      'ElMessage.info(',
      '业务 API 仍需用真实 URL、测试参数和成功回执完成联调后才算已接通',
      '配置检查会按门禁尝试真实 Ping',
      '仅保存授权参数，配置真实 Ping URL 或业务 API URL 后才能执行外部检查',
      "if (status === 'configured') return 'blue'",
      'goCapabilityMatrix',
      "router.push('/system/capabilities#current-settings')",
      '未发送外部平台请求，不代表订单/发货/退款 API 已接通',
      '成功只证明本次 Ping/检查接口真实可访问，订单/发货/退款 API 仍需逐操作业务 API 联调',
      '平台 Ping 检查完成：正常 ${normalCount}，真实外部请求 ${externalRequestCount}；成功只证明这些 Ping/检查接口真实可访问',
      '真实外部请求',
      '异常平台不会算已接通',
      '部分平台未发送外部请求，不能证明所有平台订单/发货/退款 API 已接通',
      '不能证明订单/发货/退款 API 已接通'
    ],
    excludes: [
      "ElMessage.success('平台配置检查已完成')",
      'ElMessage.success(`平台检查完成：正常 ${normalCount}，真实外部请求 ${externalRequestCount}`)',
      'ElMessage.success(\n      result.businessApiUrl',
      "authorizationConfig.configured ? 'green' : 'orange'",
      '平台授权配置已保存，业务 API 调用会真实请求外部平台',
      '平台授权配置已保存，检查连接会真实请求 Ping URL',
      '检查连接会按门禁尝试真实 Ping',
      "configured: '已配置'",
      "if (status === 'configured' || status === 'not_required') return 'green'"
    ]
  },
  {
    name: 'platform-test-cases-call-connection-check-config-check',
    file: 'docs/TEST_CASES.md',
    includes: [
      '配置检查不能伪装真实业务 API 接通',
      '未配置真实 Ping URL 或业务 API Adapter',
      '只能保存授权参数/配置',
      '不能证明订单、发货或退款 API 已接通'
    ],
    excludes: ['测试连接不能伪装真实成功']
  },
  {
    name: 'platform-api-doc-calls-telegram-check-config-check',
    file: 'docs/API.md',
    includes: [
      '是兼容命名的“配置检查”入口',
      'Telegram 仅启用通知配置时，配置检查不会发送 Telegram API',
      '成功只证明该 Ping 接口可访问',
      '不证明订单、发货或退款 API 全部接通'
    ],
    excludes: ['平台连接检查不会发送 Telegram API']
  },
  {
    name: 'platform-api-ping-is-real-executor',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'testConfiguredPlatformApi',
      'metadata.externalRequestSent === true ? 1 : 0',
      'apiPingUrl',
      'fetch(apiPingUrl',
      'platform_api_ping',
      '真实平台 Ping 成功',
      'apiSignatureMode',
      'apiSignaturePayloadTemplate',
      'apiSignatureDigestEncoding',
      'renderPlatformApiSignaturePayloadTemplate',
      'applyPlatformApiSignatureHeaders',
      'getPlatformExecutionUrlBlockReason',
      'placeholder_api_ping_url',
      'externalRequestSent: true',
      'externalRequestSent: false',
      '示例占位 URL',
      "createHmac('sha256'"
    ]
  },
  {
    name: 'telegram-platform-check-is-not-config-only-success',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'telegram_real_test_required',
      'realTelegramApiSent: false',
      'externalRequestSent: false',
      'Telegram 已启用配置，但平台连接检查未发送 Telegram API',
      'Telegram 已启用配置；平台列表未发送 Telegram API',
      "status: 'warning'",
      'requestCount: 0'
    ],
    excludes: [
      'Telegram 配置存在；真实发送请使用通知中心 Telegram 测试',
      "status: ok ? 'success' : 'failed'",
      "telegramEnabledCount > 0 ? 'normal' : 'warning'",
      "count > 0 ? 'normal' : 'warning'"
    ]
  },
  {
    name: 'notification-system-retry-is-labeled-as-in-app-restore',
    file: 'apps/api/src/notifications/notifications.service.ts',
    includes: [
      'in_app_notification_restored',
      'externalSenderInvoked: false',
      'Restored in-app notification log'
    ]
  },
  {
    name: 'notification-telegram-retry-uses-original-recipient',
    file: 'apps/api/src/notifications/notifications.service.ts',
    includes: [
      'findTelegramConfigForRetry',
      'chatId: recipient',
      'enabled: true',
      'recipient: config.chatId'
    ]
  },
  {
    name: 'notification-admin-distinguishes-telegram-resend-from-in-app-restore',
    file: 'apps/admin/src/views/system/NotificationsView.vue',
    includes: [
      '通知规则已保存；只更新后续事件触发配置，不会立即发送通知',
      '通知规则已启用；只有后续匹配事件触发后才会发送通知',
      '通知规则已停用；只影响后续事件，不会撤回已发送通知',
      '通知模板已保存；只影响后续通知内容，不会立即发送消息',
      'Telegram 配置已保存；只有测试发送成功后才证明 Bot 和 Chat ID 可达',
      'Telegram 测试发送成功',
      '恢复站内',
      '重新发送',
      'Telegram 通知已重新发送',
      '站内通知已恢复；未触发外部发送',
      'Telegram 会重新调用 API，站内通知只恢复站内记录'
    ],
    excludes: [
      "ElMessage.success('通知规则已保存')",
      "ElMessage.success('通知规则已启用')",
      "ElMessage.success('通知规则已停用')",
      "ElMessage.success('通知模板已保存')",
      "ElMessage.success('Telegram 配置已保存')"
    ]
  },
  {
    name: 'security-admin-mfa-setup-does-not-fake-enabled',
    file: 'apps/admin/src/views/system/SecurityView.vue',
    includes: [
      'MFA 绑定密钥已生成；输入验证码并启用后才会生效',
      'MFA 已启用',
      'securityApi.setupMyMfa',
      'securityApi.enableMyMfa'
    ],
    excludes: ["ElMessage.success('MFA 绑定密钥已生成')"]
  },
  {
    name: 'security-admin-mfa-settings-copy-matches-enforcement',
    file: 'apps/admin/src/views/system/SecurityView.vue',
    includes: [
      '开启全局 MFA 策略；已绑定账号登录会校验验证码',
      '全局 MFA 开启后，未绑定 MFA 的管理员登录会被阻止',
      '连续登录失败达到这个次数后，系统会标记异常并触发安全通知',
      'MFA 设置已保存；已绑定账号登录会校验 MFA，管理员强制会阻止未绑定管理员登录',
      '密码策略已保存；新建用户和重置密码会按此校验，已存在密码不会自动重置'
    ],
    excludes: ["ElMessage.success('MFA 设置已保存')", "ElMessage.success('密码策略已保存')"]
  },
  {
    name: 'security-admin-mfa-settings-enforced-by-login',
    file: 'apps/api/src/auth/auth.service.ts',
    includes: [
      'getMfaLoginRequirementForUser',
      'mfaRequirement.required',
      'mfaRequirement.bound',
      "failureReason: 'mfa_not_bound'",
      '管理员账号必须先绑定 MFA 后才能登录'
    ],
    excludes: ['const mfaRequired = await this.securityService.isMfaRequiredForUser']
  },
  {
    name: 'security-password-failure-threshold-is-real',
    file: 'apps/api/src/security/security.service.ts',
    includes: [
      'getLoginFailureRiskContext',
      'maxFailedAttempts',
      'getPositiveIntegerSetting',
      'continuousFailure: failureCount >= threshold',
      'threshold,'
    ],
    excludes: ['continuousFailure: failureCount >= LOGIN_FAILURE_THRESHOLD']
  },
  {
    name: 'security-ip-automation-scope-is-not-fake-enforced',
    file: 'apps/api/src/security/security.service.ts',
    includes: [
      'ENFORCED_IP_WHITELIST_SCOPES',
      "new Set<IpWhitelistScope>(['admin', 'api'])",
      'assertIpScopeIsEnforced',
      'automation IP whitelist scope is not enforced yet'
    ]
  },
  {
    name: 'security-ip-automation-scope-not-offered-in-admin',
    file: 'apps/admin/src/utils/systemQuickOptions.ts',
    includes: [
      'export const defaultSecurityIpScopes',
      "{ value: 'admin', label: '后台' }",
      "{ value: 'api', label: 'API' }",
      'legacySecurityIpScopes',
      '自动化（保留，未接入守卫）',
      'enforcedSecurityIpScopes'
    ],
    excludes: ["{ value: 'automation', label: '自动化' }"]
  },
  {
    name: 'security-ip-admin-copy-does-not-claim-automation-guard',
    file: 'apps/admin/src/views/system/SecurityView.vue',
    includes: [
      '当前用于后台登录和 API 请求白名单',
      '选择这条 IP 白名单规则作用在哪类已接入守卫的入口',
      '自动化独立守卫未接入前不能新建自动化范围',
      '配置后台登录和 API 请求已接入守卫的 IP/CIDR 白名单规则'
    ],
    excludes: [
      '后台、API 和自动化访问范围',
      '自动化 Worker 选自动化',
      '用于后台、API 或自动化白名单'
    ]
  },
  {
    name: 'security-admin-mfa-settings-enforcement-service-tested',
    file: 'apps/api/src/security/security.service.spec.ts',
    includes: [
      'requires MFA for an administrator when the global admin policy is enabled',
      'requires MFA for a user with bound MFA even when admin forcing is off',
      'uses configured password policy failure threshold for continuous login alerts',
      'rejects automation IP whitelist scope because no automation guard reads it yet',
      'admin_required',
      'bound_user'
    ]
  },
  {
    name: 'security-admin-mfa-unbound-login-block-tested',
    file: 'apps/api/src/auth/auth.service.spec.ts',
    includes: [
      'blocks administrator login when MFA is mandatory but not bound',
      "failureReason: 'mfa_not_bound'",
      '管理员账号必须先绑定 MFA 后才能登录'
    ]
  },
  {
    name: 'security-center-capability-boundary-documented',
    file: 'docs/FEATURE_CAPABILITY_MATRIX.md',
    includes: [
      '## 安全中心',
      '新建用户和更新用户密码时会读取当前密码策略',
      'maxFailedAttempts',
      '未绑定 MFA 的 `admin` 角色账号会被阻止登录',
      'mfa_not_bound',
      '登录发 token 前会校验 `admin/api` 白名单',
      '历史枚举里保留的 `automation` 作用域当前没有独立自动化 HTTP 守卫',
      '批准动作本身不会自动展示敏感字段'
    ]
  },
  {
    name: 'platform-business-api-real-adapter-exists',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'callPlatformBusinessApi',
      'callConfiguredPlatformBusinessApi',
      'metadata.externalRequestSent === true ? 1 : 0',
      'businessApiUrl',
      'businessApiOperations',
      'businessApiOperationEvidence',
      'businessApiRequiredOperations',
      'businessApiMissingRequiredOperations',
      'businessApiRequiredOperationCoveragePassed',
      'PLATFORM_BUSINESS_API_DEFAULT_REQUIRED_OPERATIONS',
      'PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS',
      'getPlatformBusinessApiRequiredOperations',
      'getMissingRequiredPlatformBusinessApiOperations',
      'operationConfigFingerprint',
      'externalRequestSent',
      'httpStatus',
      'isSuccessfulHttpStatus',
      'responseSuccessEvidence',
      'getPlatformBusinessApiResponseSuccessEvidence',
      'getPlatformBusinessApiResponseSuccessEvidenceMetadata',
      'hasStandardPlatformBusinessApiSuccessEvidence',
      'getPlatformBusinessApiOperationConfigFingerprint',
      'toStableJsonString',
      'getPlatformBusinessApiOperationEvidence',
      'isPlatformBusinessApiOperationEvidenceLog',
      'authorization.updatedAt',
      'finishedAt: { gte: authorization.updatedAt }',
      'createdAt: { gte: authorization.updatedAt }',
      'requestCount: { gt: 0 }',
      'normalizeUrlTemplate',
      'renderPlatformBusinessApiUrlTemplate',
      'business_api_url_template_missing_values',
      'business_api_url_template_invalid',
      'resolvePlatformBusinessApiOperation',
      'idempotencyKeyTemplate',
      'business_api_idempotency_duplicate_success',
      '未再次请求外部平台',
      'externalRequestSent: false',
      'business_api_idempotency_template_missing_values',
      'business_api_idempotency_template_invalid',
      'findSuccessfulPlatformBusinessApiIdempotencyLog',
      'requestCount: 0',
      'payloadTemplate',
      'requestHeadersTemplate',
      'buildPlatformBusinessApiRequestHeaders',
      'business_api_header_template_missing_values',
      'business_api_header_template_invalid',
      'buildPlatformBusinessApiGetUrl',
      'toPlatformBusinessApiQueryItems',
      'getPlatformBusinessApiTemplateMissingValues',
      'business_api_template_missing_values',
      '业务 API 模板缺少必填数据',
      'renderPlatformBusinessApiTemplate',
      'apiSignaturePayloadTemplate',
      'apiSignatureDigestEncoding',
      'responseSuccessPath',
      'getMissingPlatformBusinessApiPathFailure',
      'platform response missing',
      'getPlatformBusinessApiSuccessEvidenceMissingMessage',
      'platform response missing business success evidence',
      'is not a standard success value',
      'standard_field',
      'configured_success_path',
      'configured_code_path',
      'isPlatformBusinessApiFailureValue',
      "'fail'",
      'getPlatformBusinessApiFailureMessage',
      'fetch(requestUrl',
      'externalRequestSent: true',
      'platform_business_api',
      '业务 API 调用成功',
      '业务 API URL 未配置',
      'placeholder_business_api_url',
      '示例占位 URL',
      'getPlatformApiFailureMessage'
    ]
  },
  {
    name: 'platform-business-api-route-exists',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: [
      "@Post('platforms/:platform/business-api')",
      'callPlatformBusinessApi',
      'platform.business_api.called'
    ]
  },
  {
    name: 'platform-business-api-visible-in-admin',
    file: 'apps/admin/src/views/system/PlatformStatusView.vue',
    includes: [
      '业务 API URL',
      'businessApiUrl',
      'businessApiMethod',
      'businessApiSyncType',
      'businessApiOperationsText',
      'businessApiPayloadText',
      'businessApiMetadataText',
      'businessApiIdempotencyKey',
      'businessApiOperationEvidenceItems',
      'businessApiRequiredOperations',
      'businessApiMissingRequiredOperations',
      '缺必需操作',
      '当前平台还不能声明订单、发货、退款业务 API 全部联调',
      '业务 API 联调证据',
      '当前模板/鉴权/签名指纹下的真实请求成功日志',
      '配置指纹',
      '已联调',
      '待联调',
      'refreshAuthorizationConfig',
      'parseBusinessApiCallObject',
      '填入联调字段',
      '联调 Payload',
      'lastBusinessApiResult',
      '最近业务 API 联调结果',
      'businessApiExternalRequestText',
      '未发送（幂等保护）',
      '只代表当前平台、当前操作模板和本次回执字段通过',
      '不代表该平台所有订单/发货/退款接口都已联调',
      'business-api-result-panel',
      'businessApiOperationOptions',
      'businessApiOperationPresets',
      'fillBusinessApiPresetTemplates',
      '填入标准模板',
      '已填入标准业务 API 模板草稿；尚未保存配置，也不代表平台业务 API 已联调',
      '示例 URL 和缺失变量都会被拦截',
      '{{payload.orderId}}',
      'order_sync',
      'delivery_push',
      'refund_query',
      'payloadTemplate',
      'requestHeadersTemplate',
      'apiSignaturePayloadTemplate',
      'apiSignatureDigestEncoding',
      'idempotencyKeyTemplate',
      '签名原文模板',
      'responseSuccessPath',
      '调用业务 API',
      'opsApi.callPlatformBusinessApi'
    ],
    excludes: ['已填入标准业务 API 模板；示例 URL 和缺失变量会被后端拦截']
  },
  {
    name: 'platform-business-api-evidence-visible-in-capability-matrix',
    file: 'apps/admin/src/views/system/CapabilityMatrixView.vue',
    includes: [
      'platformAuthorizationDetails',
      'platformAuthorizationDetailFailureCount',
      'opsApi.platformAuthorization',
      'businessApiOperationEvidence',
      'businessApiMissingRequiredOperations',
      'platformBusinessApiMissingRequiredOperationItems',
      'platformBusinessApiRequiredCoverageSummary',
      '缺必需操作',
      'platformBusinessApiEvidenceSummary',
      'platformBusinessApiVerifiedEvidenceItems',
      '当前配置指纹下已有真实成功日志',
      '0/0，不能证明订单/发货/退款 API 已接通',
      '部分读取失败',
      '真实联调'
    ]
  },
  {
    name: 'automation-evidence-status-script-exists',
    file: 'scripts/automation-evidence-status.mjs',
    includes: [
      'Automation evidence status',
      'defaultActionWorkerCommand',
      'defaultActionWorkerArgs',
      'defaultBalanceWorkerCommand',
      'defaultBalanceWorkerArgs',
      'workerDisabledValues',
      'APPLE_ACTION_WORKER_DISABLED',
      'APPLE_ACTION_WORKER_COMMAND',
      'APPLE_BALANCE_WORKER_DISABLED',
      'APPLE_BALANCE_WORKER_COMMAND',
      'usingBuiltInDefault',
      'apple_web_worker',
      'apple_action_worker',
      'apple_balance_worker',
      'appleWebEvidenceResultStatuses',
      '!appleWebEvidenceResultStatuses.has(resultStatus)',
      'isAppleCredentialPageUrl',
      'rejectCredentialPage',
      "rejectCredentialPage: resultStatus === 'normal'",
      'rejectCredentialPage: true',
      "url.protocol === 'https:'",
      'evidence.pageUrl ?? evidence.url',
      'evidence.pageSummary',
      'apple_normal_status_history',
      '历史 normal 账号官网证据',
      "status: 'normal'",
      'statusChecks',
      'automationTasks',
      'needsReviewSamples',
      'apple:normal-evidence-audit -- --env-file=.env.production --strict',
      'businessApiOperationEvidence',
      'platformOAuthRefreshEvidenceSource',
      'platform_oauth_refresh',
      'oauthRefreshConfigFingerprint',
      'getPlatformOAuthRefreshConfigFingerprint',
      'isMatchingPlatformOAuthRefreshLog',
      'checkPlatformOAuthRefreshEvidence',
      'authorization_config、oauth_start、oauth_callback',
      'operationConfigFingerprint',
      'platform_business_api',
      'defaultPlatformBusinessRequiredOperations',
      'PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS',
      'getMissingRequiredPlatformBusinessOperations',
      'missingRequiredOperations',
      'isSuccessfulHttpStatus',
      'hasPlatformBusinessApiResponseSuccessEvidence',
      'responseSuccessEvidence',
      'log.platform !== platform',
      'platform: { in: platforms }',
      'Hard gate active',
      'AUTOMATION_EVIDENCE_REQUIRE',
      'Env precedence: inherited process env > .env.production > .env',
      'jsonMode',
      "process.argv.includes('--json')",
      'printJsonSummary',
      'printSummary',
      'checks: getJsonChecks()',
      'Automation evidence gate did not pass; do not claim full automation.',
      'process.env.FIRST_RELEASE_MODE',
      'loadEvidenceEnv',
      'overrideLoaded',
      'preservedInheritedCount'
    ]
  },
  {
    name: 'automation-evidence-status-prints-next-actions',
    file: 'scripts/automation-evidence-status.mjs',
    includes: [
      'Next actions',
      'getCheckNextActions',
      'apple-web:runtime-check -- --strict --apple-login-page',
      'apple-action:contract-check -- --strict',
      'apple-balance:contract-check -- --strict',
      'scripts/fixtures/platform-oauth-refresh-smoke.example.json',
      'npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json',
      'oauthRefreshConfigFingerprint',
      'businessApiOperationEvidence',
      'scripts/fixtures/platform-business-api-smoke.example.json',
      'npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json',
      '重复幂等键',
      'apple:normal-evidence-audit -- --env-file=.env.production --strict',
      '不能确认官网证据的历史 normal 账号',
      'apple_accounts、apple_account_status_checks、automation_tasks、system_parameters、platform_sync_logs',
      '数据库不可达不能证明 Apple 或平台自动化已经真实可用'
    ]
  },
  {
    name: 'automation-evidence-strict-is-hard-gate',
    file: 'scripts/automation-evidence-status.mjs',
    includes: [
      "process.argv.includes('--strict')",
      'strict || process.env.AUTOMATION_EVIDENCE_REQUIRE',
      "releaseMode === 'full_auto'",
      'const hardGate = getRequireAutomationEvidence(releaseMode)',
      'if (hardGate && !result.ok) process.exitCode = 1'
    ]
  },
  {
    name: 'automation-evidence-status-wired-to-release-review',
    file: 'scripts/release-review.mjs',
    includes: [
      'Release Blockers',
      'scripts/release-blockers.mjs',
      'failOnBlockingItems',
      'Blocking items:',
      'Release blockers reported',
      'release:ready cannot pass while blockers remain',
      'Automation Evidence Status',
      'scripts/automation-evidence-status.mjs',
      'Automation evidence did not pass',
      'release:ready does not prove Apple status/action/balance, historical normal Apple ID, or platform full automation is production-ready',
      'historical normal Apple ID',
      'Semi-auto release readiness gate passed with warnings',
      'do not claim full automation until Apple, historical normal Apple ID, and platform automation evidence passes',
      'Warnings:'
    ]
  },
  {
    name: 'strict-acceptance-launch-runs-release-ready',
    file: 'scripts/acceptance-launch-local.sh',
    includes: [
      'RELEASE_READY_STATUS',
      'npm run release:ready',
      'REQUIRE_PROD_ENV',
      'REQUIRE_MANUAL_GATES',
      'Release readiness gate status',
      'REQUIRE_PROD_ENV=1 REQUIRE_MANUAL_GATES=1 npm run acceptance:launch'
    ]
  },
  {
    name: 'readme-strict-acceptance-command-does-not-skip-manual-gates',
    file: 'README.md',
    includes: [
      'automation:evidence-status:strict',
      '生产库不可达',
      '发布阻塞项',
      'REQUIRE_PROD_ENV=1 REQUIRE_MANUAL_GATES=1 npm run acceptance:launch'
    ],
    excludes: ['REQUIRE_PROD_ENV=1 npm run acceptance:launch']
  },
  {
    name: 'automation-evidence-status-wired-to-release-blockers',
    file: 'scripts/release-blockers.mjs',
    includes: [
      'automationEvidenceStatus',
      'scripts/automation-evidence-status.mjs',
      'AUTOMATION_EVIDENCE_REQUIRE',
      'Full automation evidence',
      'npm run automation:evidence-status:strict'
    ],
    excludes: ['env AUTOMATION_EVIDENCE_REQUIRE=true npm run automation:evidence-status:strict']
  },
  {
    name: 'automation-evidence-next-actions-visible-in-release-blockers',
    file: 'scripts/release-blockers.mjs',
    includes: [
      'details: firstLines(result.stdout || result.stderr, 80)',
      'Automation evidence details:',
      'jsonMode',
      "process.argv.includes('--json')",
      'printJsonReport',
      'buildNextActions',
      'buildRepairSteps',
      'Next actions',
      'Repair order',
      'redactReportValue',
      'redactReportText',
      "command: 'npm run release:blockers'",
      "mode: 'read_only'",
      'counts: {',
      'blockers',
      'deferredItems',
      'evidenceWarnings',
      "finalGate: 'npm run release:ready'",
      'AUTOMATION_EVIDENCE_REQUIRE',
      'Full automation evidence',
      'historical normal Apple ID evidence'
    ]
  },
  {
    name: 'release-blockers-warns-when-evidence-unavailable',
    file: 'scripts/release-blockers.mjs',
    includes: [
      'Production database evidence',
      'Production database was not reachable; launch checklist, Telegram evidence, and live automation evidence were not verified from production data.',
      'maintenance_launch_checklist, telegram_configs, automation_tasks, system_parameters, and platform_sync_logs',
      'npm run prod:db:diagnose',
      'npm run launch:gates:strict && npm run automation:evidence-status:strict',
      'Evidence warnings',
      'Production database evidence unavailable',
      'Full automation evidence not verified',
      'historical normal Apple ID evidence',
      'Env precedence: inherited process env > .env.production > .env',
      'process.env.FIRST_RELEASE_MODE',
      'loadReleaseEnv',
      'overrideLoaded',
      'preservedInheritedCount',
      'this is not proof that full automation is production-ready'
    ],
    excludes: ['from available local checks; review evidence warnings']
  },
  {
    name: 'manual-gates-use-production-env-priority',
    file: 'scripts/manual-gates-status.mjs',
    includes: [
      'Env precedence: inherited process env > .env.production > .env',
      'process.env.FIRST_RELEASE_MODE',
      'loadReleaseEnv',
      'overrideLoaded',
      'preservedInheritedCount',
      'Manual launch gates',
      "if (production.ok) runtimePassedIds.add('prod_env')",
      'runtimeFailureDetails',
      "runtimeFailureDetails.set('git_baseline', git.detail)",
      'runtime detail:',
      'Database unavailable at'
    ],
    excludes: ["runtimePassedIds.add('git_baseline')"]
  },
  {
    name: 'launch-status-uses-production-env-priority',
    file: 'scripts/launch-status.mjs',
    includes: [
      'Env precedence: inherited process env > .env.production > .env',
      "inheritedEnvKeys.has('FIRST_RELEASE_MODE')",
      'processMode',
      'loadReleaseEnv',
      'overrideLoaded',
      'preservedInheritedCount',
      'Launch status',
      'Manual gates source',
      "!checklistPassed(manualGates, 'git_baseline')",
      'Launch checklist unavailable',
      '记录 Git 基线、提交和推送策略确认凭证',
      'prod:db:diagnose',
      'run npm run release:ready and REQUIRE_PROD_ENV=1 REQUIRE_MANUAL_GATES=1 npm run acceptance:launch',
      'Use npm run git:readiness:verbose before any approved commit/push.'
    ],
    excludes: ['run npm run acceptance:launch and npm run git:readiness']
  },
  {
    name: 'release-blockers-requires-git-baseline-checklist-evidence',
    file: 'scripts/release-blockers.mjs',
    includes: [
      "run('git', ['status', '--short', '--untracked-files=all'])",
      'Git readiness scan passed, but working tree has uncommitted or untracked files pending review.',
      'Git readiness scan passed, but working tree still has uncommitted or untracked files and git_baseline is not passed.',
      "database.ok && !checklistPassed(database, 'git_baseline')",
      'Git baseline checklist evidence',
      'Git readiness passed, but git_baseline is not passed in the production launch checklist.',
      'Confirm the Git baseline, commit/push strategy, and reviewed clean working tree',
      'npm run launch:gates:strict && npm run git:readiness:verbose'
    ]
  },
  {
    name: 'launch-checklist-uses-production-env-priority',
    file: 'scripts/record-launch-checklist.mjs',
    includes: [
      'Env precedence: inherited process env > .env.production > .env',
      'process.env.FIRST_RELEASE_MODE',
      'loadReleaseEnv',
      'overrideLoaded',
      'preservedInheritedCount',
      'Launch checklist evidence recorded',
      'Database unavailable at'
    ]
  },
  {
    name: 'release-handoff-docs-warn-semi-auto-is-not-full-auto',
    file: 'docs/FIRST_RELEASE_HANDOFF.md',
    includes: [
      '只能按 `semi_auto` 首版发布',
      '不允许宣称 Apple / 平台 full automation 已生产可用',
      'npm run automation:full-ready',
      'npm run automation:evidence-status:strict',
      '未完成前不能对外声称系统已经 full automation production-ready'
    ]
  },
  {
    name: 'release-gate-docs-warn-automation-warning-is-not-full-auto',
    file: 'docs/PRODUCTION_ENV_RELEASE_GATE.md',
    includes: [
      '只表示 `semi_auto` 首版发布门禁通过',
      '不代表 Apple / 平台 full automation production-ready',
      'npm run automation:full-ready',
      'npm run automation:evidence-status:strict',
      '全自动缺口修复顺序',
      '不要直接跳到 `full_auto`',
      'npm run automation:smoke-inputs:init',
      'npm run automation:smoke-inputs:plan',
      '--dir /path/to/secure-smoke-inputs',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      '默认不覆盖已有真实输入',
      '只输出 JSON 路径，不打印 Apple ID、密码、Token 或订单内容',
      'APPLE_WEB_CHECK_GATEWAY_REGIONS',
      'APPLE_ACTION_WORKER_DISABLED',
      'scripts/fixtures/apple-action-task-smoke.example.json',
      'npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json',
      '关闭 T1702 / full automation 动作缺口',
      'requireFullCoverage=true',
      'allowDestructiveActions=true',
      'APPLE_BALANCE_WORKER_DISABLED',
      'scripts/fixtures/apple-balance-task-smoke.example.json',
      'npm run apple-balance:task-smoke -- --input /secure/apple-balance-task-smoke.json',
      'requestCount>0',
      'externalRequestSent=true',
      '只有该命令整体通过，才允许宣称 Apple / 平台 full automation production-ready'
    ]
  },
  {
    name: 'automation-evidence-status-package-script',
    file: 'package.json',
    includes: [
      'prod:db:diagnose',
      'automation:evidence-status',
      'automation:evidence-status:strict',
      'automation:full-ready'
    ]
  },
  {
    name: 'built-in-apple-worker-contract-check-package-script',
    file: 'package.json',
    includes: [
      'apple-workers:built-in-contract-check',
      'apple-workers:real-smoke',
      'scripts/apple-built-in-workers-contract-check.mjs'
    ]
  },
  {
    name: 'built-in-apple-worker-contract-check-script',
    file: 'scripts/apple-built-in-workers-contract-check.mjs',
    includes: [
      'Built-in Apple workers contract check',
      'protocol-only check',
      'No files, database rows, Apple pages, platform APIs',
      'APPLE_ACTION_WORKER_COMMAND',
      'scripts/apple-action-worker.mjs',
      'APPLE_BALANCE_WORKER_COMMAND',
      'scripts/apple-account-balance-worker.mjs',
      'synthetic contract payloads',
      'does not prove Apple login',
      'automation:full-ready'
    ]
  },
  {
    name: 'apple-action-contract-check-uses-built-in-default-worker',
    file: 'scripts/apple-action-worker-contract-check.mjs',
    includes: [
      'defaultActionWorkerCommand',
      'defaultActionWorkerArgs',
      'APPLE_ACTION_WORKER_DISABLED',
      'usingBuiltInDefault',
      'useFallbackForEmptyArray',
      '未显式配置 APPLE_ACTION_WORKER_COMMAND，已使用内置默认动作 Worker 起点'
    ],
    excludes: ['const command = normalizeString(process.env.APPLE_ACTION_WORKER_COMMAND);']
  },
  {
    name: 'apple-balance-contract-check-uses-built-in-default-worker',
    file: 'scripts/apple-balance-worker-contract-check.mjs',
    includes: [
      'defaultBalanceWorkerCommand',
      'defaultBalanceWorkerArgs',
      'APPLE_BALANCE_WORKER_DISABLED',
      'usingBuiltInDefault',
      'useFallbackForEmptyArray',
      '未显式配置 APPLE_BALANCE_WORKER_COMMAND，已使用内置默认余额 Worker 起点'
    ],
    excludes: ['const command = normalizeString(process.env.APPLE_BALANCE_WORKER_COMMAND);']
  },
  {
    name: 'default-env-disables-apple-workers-and-allows-v2-exchange-automation',
    file: '.env.example',
    includes: [
      'APPLE_WEB_CHECK_WORKER_ENABLED=false',
      'APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP=false',
      'APPLE_ACTION_WORKER_DISABLED=true',
      'ID_BUSINESS_V2_APPLE_WORKER_ENABLED=false',
      'ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP=false',
      'APPLE_BALANCE_WORKER_DISABLED=true',
      'V2 exchange-rate networking emergency switch',
      'ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED=true'
    ],
    excludes: [
      'APPLE_WEB_CHECK_WORKER_ENABLED=true',
      'APPLE_ACTION_WORKER_DISABLED=false',
      'ID_BUSINESS_V2_APPLE_WORKER_ENABLED=true',
      'ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP=true',
      'APPLE_BALANCE_WORKER_DISABLED=false',
      'APPLE_GIFT_CARD_OCR_ENABLED='
    ]
  },
  {
    name: 'production-example-disables-apple-workers-and-allows-v2-exchange-automation',
    file: '.env.production.example',
    includes: [
      'APPLE_WEB_CHECK_GATEWAY_REGIONS=US',
      'APPLE_WEB_CHECK_WORKER_ENABLED=false',
      'APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP=false',
      'APPLE_ACTION_WORKER_DISABLED=true',
      'ID_BUSINESS_V2_APPLE_WORKER_ENABLED=false',
      'ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP=false',
      'APPLE_BALANCE_WORKER_DISABLED=true',
      'V2 exchange-rate networking emergency switch',
      'ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED=true'
    ],
    excludes: [
      'APPLE_WEB_CHECK_WORKER_ENABLED=true',
      'APPLE_ACTION_WORKER_DISABLED=false',
      'ID_BUSINESS_V2_APPLE_WORKER_ENABLED=true',
      'ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP=true',
      'APPLE_BALANCE_WORKER_DISABLED=false',
      'APPLE_GIFT_CARD_OCR_ENABLED='
    ]
  },
  {
    name: 'apple-workers-real-smoke-package-script',
    file: 'package.json',
    includes: ['apple-workers:real-smoke', 'scripts/apple-workers-real-smoke.mjs']
  },
  {
    name: 'apple-status-real-smoke-package-script',
    file: 'package.json',
    includes: ['apple-status:real-smoke', 'scripts/apple-status-real-smoke.mjs']
  },
  {
    name: 'apple-status-task-smoke-package-script',
    file: 'package.json',
    includes: ['apple-status:task-smoke', 'scripts/apple-status-task-smoke.mjs']
  },
  {
    name: 'apple-action-task-smoke-package-script',
    file: 'package.json',
    includes: ['apple-action:task-smoke', 'scripts/apple-action-task-smoke.mjs']
  },
  {
    name: 'apple-balance-task-smoke-package-script',
    file: 'package.json',
    includes: ['apple-balance:task-smoke', 'scripts/apple-balance-task-smoke.mjs']
  },
  {
    name: 'platform-oauth-refresh-smoke-package-script',
    file: 'package.json',
    includes: ['platform-oauth-refresh:smoke', 'scripts/platform-oauth-refresh-smoke.mjs']
  },
  {
    name: 'platform-business-api-smoke-package-script',
    file: 'package.json',
    includes: ['platform-business-api:smoke', 'scripts/platform-business-api-smoke.mjs']
  },
  {
    name: 'full-automation-smoke-inputs-check-package-script',
    file: 'package.json',
    includes: ['automation:smoke-inputs-check', 'scripts/full-automation-smoke-inputs-check.mjs']
  },
  {
    name: 'full-automation-smoke-inputs-init-package-script',
    file: 'package.json',
    includes: ['automation:smoke-inputs:init', 'scripts/full-automation-smoke-inputs-init.mjs']
  },
  {
    name: 'full-automation-smoke-inputs-plan-package-script',
    file: 'package.json',
    includes: ['automation:smoke-inputs:plan', 'scripts/full-automation-smoke-inputs-plan.mjs']
  },
  {
    name: 'apple-workers-real-smoke-example-input-exists',
    file: 'scripts/fixtures/apple-worker-smoke.example.json',
    includes: [
      '"checks": ["balance", "check_renewal"]',
      'replace_with_real_test_apple_id@example.com',
      'replace_with_real_test_password',
      '"expectedRenewalText": ""'
    ]
  },
  {
    name: 'apple-status-real-smoke-example-input-exists',
    file: 'scripts/fixtures/apple-status-smoke.example.json',
    includes: [
      '"expectedResultStatus": "normal"',
      '"expectedCountry": "US"',
      'replace_with_real_test_apple_id@example.com',
      'replace_with_real_test_password',
      '"signInUrl": "https://account.apple.com/sign-in"'
    ]
  },
  {
    name: 'apple-status-task-smoke-example-input-exists',
    file: 'scripts/fixtures/apple-status-task-smoke.example.json',
    includes: [
      '"adminApiBaseUrl": "https://your-admin-api.example.com/api"',
      '"adminBearerToken": "replace_with_admin_bearer_token"',
      '"appleAccountId": "replace_with_existing_disposable_test_apple_account_id"',
      '"expectedResultStatus": "normal"',
      '"gatewayRegion": "US"',
      '"pollIntervalMs": 5000'
    ]
  },
  {
    name: 'apple-action-task-smoke-example-input-exists',
    file: 'scripts/fixtures/apple-action-task-smoke.example.json',
    includes: [
      '"adminApiBaseUrl": "https://your-admin-api.example.com/api"',
      '"adminBearerToken": "replace_with_admin_bearer_token"',
      '"appleAccountId": "replace_with_existing_disposable_test_apple_account_id"',
      '"taskTypes": ["check_renewal"]',
      '"allowDestructiveActions": false',
      '"requireFullCoverage": false',
      '"confirmTopupAutomation": false',
      '"confirmCancelSubscriptionAutomation": false',
      '"confirmChangePhoneAutomation": false',
      '"confirmChangeSecurityAutomation": false',
      '"expectedResultStates": {',
      '"check_renewal": "completed"',
      '"pollIntervalMs": 5000'
    ]
  },
  {
    name: 'apple-balance-task-smoke-example-input-exists',
    file: 'scripts/fixtures/apple-balance-task-smoke.example.json',
    includes: [
      '"adminApiBaseUrl": "https://your-admin-api.example.com/api"',
      '"adminBearerToken": "replace_with_admin_bearer_token"',
      '"appleAccountId": "replace_with_existing_disposable_test_apple_account_id"',
      '"expectedBalance": null',
      '"expectedCurrency": "USD"',
      '"pollIntervalMs": 5000'
    ]
  },
  {
    name: 'production-smoke-input-guard-exists',
    file: 'scripts/smoke-input-guard.mjs',
    includes: [
      'assertNoPlaceholderSmokeInput',
      'collectPlaceholderLikeInput',
      'replace_with',
      'your-admin-api',
      'example.com',
      'example.net',
      'example.org',
      '.test',
      '.invalid',
      'replace every example value with real production-equivalent settings'
    ]
  },
  {
    name: 'full-automation-smoke-inputs-check-is-aggregate-readonly-preflight',
    file: 'scripts/full-automation-smoke-inputs-check.mjs',
    includes: [
      'Full automation smoke input preflight',
      'This check is read-only',
      'assertNoPlaceholderSmokeInput',
      '/secure/apple-status-smoke.json',
      '/secure/apple-status-task-smoke.json',
      '/secure/apple-balance-task-smoke.json',
      '/secure/apple-action-task-smoke.json',
      '/secure/apple-worker-smoke.json',
      '/secure/platform-oauth-refresh-smoke.json',
      '/secure/platform-business-api-smoke.json',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'defaultTargetDir: getDefaultSmokeInputDir()',
      'taskTypes must cover all',
      'requireFullCoverage=true is required for Apple action full-auto smoke',
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true',
      'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
      'inputPayloads.${taskType}.${confirmationField}=true',
      "for (const check of ['balance', 'check_renewal'])",
      'checks must include ${check} before Apple Worker real smoke closure',
      'requireFullCoverage=true is required for platform business API full-auto smoke',
      'order_sync',
      'delivery_push',
      'refund_query',
      'Smoke input preflight failed',
      'does not log in to Apple, call platform APIs, or write DB records'
    ]
  },
  {
    name: 'full-automation-smoke-inputs-init-is-safe-template-bootstrap',
    file: 'scripts/full-automation-smoke-inputs-init.mjs',
    includes: [
      'Full automation smoke input initializer',
      'placeholder template files only',
      'does not log in to Apple, call platform APIs, write DB records, or prove full_auto',
      'Env precedence: inherited process env > .env.production > .env',
      'loadReleaseEnv',
      'envFiles: envLoadReports',
      'preservedInheritedCount',
      'Existing files are not overwritten unless --overwrite is provided',
      'constants.COPYFILE_EXCL',
      'chmodSync(path, mode)',
      '0o700',
      '0o600',
      '/secure',
      'apple-status-smoke.json',
      'apple-status-task-smoke.json',
      'apple-balance-task-smoke.json',
      'apple-action-task-smoke.json',
      'apple-worker-smoke.json',
      'platform-oauth-refresh-smoke.json',
      'platform-business-api-smoke.json',
      'pathArg: spec.pathArg',
      'envKey: spec.envKey',
      'validForSmoke: false',
      'could not initialize smoke input at ${targetPath}',
      'If /secure cannot be created on this host',
      'rerun with --dir /path/to/secure-smoke-inputs',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'Run npm run automation:smoke-inputs-check before running any real smoke command',
      'skipped existing input; rerun with --overwrite only after backing up real secrets'
    ]
  },
  {
    name: 'full-automation-smoke-inputs-plan-is-redacted-fill-checklist',
    file: 'scripts/full-automation-smoke-inputs-plan.mjs',
    includes: [
      'Full automation smoke input fill plan',
      'This is read-only and redacted',
      'field paths only, never Apple IDs, passwords, tokens, or order payload values',
      'Env precedence: inherited process env > .env.production > .env',
      'loadReleaseEnv',
      'envFiles: envLoadReports',
      'preservedInheritedCount',
      'validForSmoke: false',
      'placeholderPaths',
      'missingRequiredPaths',
      'fullAutoWarnings',
      'smokeScript',
      'smokeCommand',
      'quoteShellArg',
      'run:  ${result.smokeCommand}',
      'apple-status:real-smoke',
      'platform-business-api:smoke',
      'taskTypes missing full-auto actions',
      'requireFullCoverage must be true',
      'allowDestructiveActions must be true',
      'inputPayloads.${taskType}.${field} must be true',
      "for (const check of ['balance', 'check_renewal'])",
      'checks must include ${check}',
      "const defaultPlatformRequiredOperations = ['order_sync', 'delivery_push', 'refund_query']",
      'requiredOperations must include ${operation}',
      'operations must include ${operation}',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'Run npm run automation:smoke-inputs-check with the same --dir or FULL_AUTOMATION_SMOKE_INPUT_DIR before any real smoke'
    ],
    excludes: ['console.log(JSON.stringify(input', 'console.log(input', 'valuePreview']
  },
  {
    name: 'apple-workers-real-smoke-is-real-and-redacted',
    file: 'scripts/apple-workers-real-smoke.mjs',
    includes: [
      'Apple workers real smoke',
      "assertNoPlaceholderSmokeInput(input, 'Apple workers real smoke')",
      '--input',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'defaultSmokeInputName',
      'apple-worker-smoke.json',
      'appleAccount.appleId and appleAccount.password are required for real smoke',
      'No database rows, platform APIs, notifications, commits, or pushes are changed',
      'may create local Playwright session files',
      'Env precedence: inherited process env > .env.production > .env',
      'loadReleaseEnv',
      'preservedInheritedCount',
      'Secret values are never printed',
      'getEffectiveWorkerConfigs',
      'APPLE_ACTION_WORKER_COMMAND',
      'APPLE_BALANCE_WORKER_COMMAND',
      'custom command',
      'scripts/apple-account-balance-worker.mjs',
      'scripts/apple-action-worker.mjs',
      'redactValue',
      'redactText',
      'validateSmokeResult',
      "url.protocol === 'https:'",
      'success result requires resultPayload.balance or resultPayload.realTimeBalance as a non-negative decimal',
      'balance success result requires resultPayload.applePageEvidence',
      'check_renewal success result requires resultPayload.applePageEvidence',
      'applePageEvidence.pageUrl must be an Apple official page URL',
      'applePageEvidence.checkedAt must be a valid timestamp',
      'applePageEvidence.actionType must match check_renewal',
      'isAppleCredentialPageUrl',
      'balance_success_evidence_invalid',
      'check_renewal_success_evidence_invalid',
      'allowManualRequired',
      'Real smoke did not pass for every selected check',
      'automation:evidence-status:strict'
    ]
  },
  {
    name: 'apple-status-real-smoke-is-real-and-redacted',
    file: 'scripts/apple-status-real-smoke.mjs',
    includes: [
      'Apple status real smoke',
      "assertNoPlaceholderSmokeInput(input, 'Apple status real smoke')",
      '--input /secure/apple-status-smoke.json',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'defaultSmokeInputName',
      'apple-status-smoke.json',
      'appleAccount.appleId and appleAccount.password are required for status smoke',
      'apple_sign_in_url_not_official',
      'must point to an Apple official HTTPS page',
      'expectedResultStatus',
      'password_error',
      'No database rows, platform APIs, notifications, commits, or pushes are changed',
      'may create local Playwright session files',
      'Secret values are never printed',
      'Successfully signed in to Apple Account management page',
      'Apple official page requires verification',
      'Apple official page reports incorrect account or password',
      'resultStatus must match expectedResultStatus',
      'applePageEvidence.pageUrl must be an Apple official page URL',
      'applePageEvidence.checkedAt must be a valid timestamp',
      'isAppleCredentialPageUrl',
      "rejectCredentialPage: expectedResultStatus === 'normal'",
      "source: 'apple_status_real_smoke'",
      'workerConfigFingerprint',
      'create a normal queued check_status task in production',
      'npm run automation:evidence-status:strict',
      'redactValue',
      'redactText'
    ]
  },
  {
    name: 'apple-status-task-smoke-is-real-and-redacted',
    file: 'scripts/apple-status-task-smoke.mjs',
    includes: [
      'Apple status task smoke',
      "assertNoPlaceholderSmokeInput(input, 'Apple status task smoke')",
      '--input /secure/apple-status-task-smoke.json',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'defaultSmokeInputName',
      'apple-status-task-smoke.json',
      'APPLE_STATUS_TASK_SMOKE_ADMIN_BASE_URL',
      'APPLE_STATUS_TASK_SMOKE_ADMIN_BEARER_TOKEN',
      'APPLE_STATUS_TASK_SMOKE_ACCOUNT_ID',
      'This creates one real check_status task through the admin API',
      'It does not create Apple accounts, enter Apple credentials itself, bypass verification, call platform APIs, send notifications directly, commit, push, or deploy',
      '/apple/automation-tasks/batch-status-check',
      '/apple/automation-tasks/${encodeURIComponent(taskId)}',
      'resultPayload.source must be apple_web_worker',
      'resultPayload.workerStatus must be success',
      'resultPayload.workerConfigFingerprint must be present',
      "url.protocol === 'https:'",
      'resultPayload.applePageEvidence.pageUrl must be an Apple official page URL',
      'resultPayload.applePageEvidence.checkedAt must be a valid timestamp',
      'isAppleCredentialPageUrl',
      "rejectCredentialPage: config.expectedResultStatus === 'normal'",
      'created task immediately requires manual verification; Worker did not run',
      'validates database-backed Apple official page evidence',
      'automation:evidence-status:strict',
      'redactValue',
      'sensitiveKeyPattern'
    ]
  },
  {
    name: 'apple-action-task-smoke-is-real-and-redacted',
    file: 'scripts/apple-action-task-smoke.mjs',
    includes: [
      'Apple action task smoke',
      "assertNoPlaceholderSmokeInput(input, 'Apple action task smoke')",
      '--input /secure/apple-action-task-smoke.json',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'defaultSmokeInputName',
      'apple-action-task-smoke.json',
      'APPLE_ACTION_TASK_SMOKE_ADMIN_BASE_URL',
      'APPLE_ACTION_TASK_SMOKE_ADMIN_BEARER_TOKEN',
      'APPLE_ACTION_TASK_SMOKE_ACCOUNT_ID',
      'This creates real high-risk Apple action tasks through the admin API',
      'Selected destructive taskTypes may change the disposable Apple test account',
      'allowDestructiveActions=true is required',
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true is required before creating destructive smoke tasks',
      'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON',
      'confirmTopupAutomation',
      'apple_action_worker_recipe_confirmation_required',
      'apple_action_worker_destructive_recipes_disabled',
      'steps must include at least one real page step',
      'APPLE_ACTION_TASK_SMOKE_REQUIRE_FULL_COVERAGE',
      'requireFullCoverage=true requires all',
      'Coverage result:',
      'This smoke passed only for selected taskTypes',
      'For T1702/full_auto closure',
      '/apple/automation-tasks',
      '/apple/automation-tasks/${encodeURIComponent(taskId)}',
      'resultPayload.source must be apple_action_worker',
      'resultPayload.workerStatus must be success',
      'resultPayload.workerConfigFingerprint must be present',
      "url.protocol === 'https:'",
      'resultPayload.applePageEvidence.pageUrl must be an Apple official page URL',
      'resultPayload.applePageEvidence.actionType must match',
      'isAppleCredentialPageUrl',
      'created task immediately requires manual verification; Apple Action Worker did not run',
      'validates database-backed Apple official page evidence',
      'automation:evidence-status:strict',
      'redactValue',
      'sensitiveKeyPattern'
    ]
  },
  {
    name: 'apple-balance-task-smoke-is-real-and-redacted',
    file: 'scripts/apple-balance-task-smoke.mjs',
    includes: [
      'Apple balance task smoke',
      "assertNoPlaceholderSmokeInput(input, 'Apple balance task smoke')",
      '--input /secure/apple-balance-task-smoke.json',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'defaultSmokeInputName',
      'apple-balance-task-smoke.json',
      'APPLE_BALANCE_TASK_SMOKE_ADMIN_BASE_URL',
      'APPLE_BALANCE_TASK_SMOKE_ADMIN_BEARER_TOKEN',
      'APPLE_BALANCE_TASK_SMOKE_ACCOUNT_ID',
      'This creates one real check_balance task through the admin API',
      'It does not create Apple accounts, enter Apple credentials itself, bypass verification, call platform APIs, send notifications directly, commit, push, or deploy',
      '/apple/automation-tasks/batches/balance-check',
      '/apple/automation-tasks/${encodeURIComponent(taskId)}',
      'resultPayload.source must be apple_balance_worker',
      'resultPayload.workerStatus must be success',
      'resultPayload.workerConfigFingerprint must be present',
      'resultPayload.balance or realTimeBalance must be a non-negative Decimal string',
      "url.protocol === 'https:'",
      'resultPayload.applePageEvidence.pageUrl must be an Apple official page URL',
      'resultPayload.applePageEvidence.checkedAt must be a valid timestamp',
      'isAppleCredentialPageUrl',
      'system balance snapshot',
      'validates database-backed Apple official balance evidence',
      'automation:evidence-status:strict',
      'redactValue',
      'sensitiveKeyPattern'
    ]
  },
  {
    name: 'platform-oauth-refresh-smoke-example-input-exists',
    file: 'scripts/fixtures/platform-oauth-refresh-smoke.example.json',
    includes: [
      '"adminApiBaseUrl": "https://your-admin-api.example.com/api"',
      '"adminBearerToken": "replace_with_admin_bearer_token"',
      '"platform": "replace_with_source_platform_code"',
      '"requireRefreshToken": false',
      '"requireFutureExpiry": true',
      '"timeoutMs": 60000'
    ]
  },
  {
    name: 'platform-business-api-smoke-example-input-exists',
    file: 'scripts/fixtures/platform-business-api-smoke.example.json',
    includes: [
      '"adminApiBaseUrl": "https://your-admin-api.example.com/api"',
      '"adminBearerToken": "replace_with_admin_bearer_token"',
      '"platform": "replace_with_source_platform_code"',
      '"discoverOperations": false',
      '"requireFullCoverage": false',
      '"allowRequiredOperationOverride": false',
      '"requiredOperations": ["order_sync", "delivery_push", "refund_query"]',
      '"operationPayloads": {',
      '"idempotencyKeys": {',
      '"operations": [',
      '"operation": "order_sync"',
      '"operation": "delivery_push"',
      '"syncType": "code_order_delivery"',
      '"idempotencyKey": "platform-smoke-delivery-test-001"',
      '"operation": "refund_query"'
    ]
  },
  {
    name: 'platform-oauth-refresh-smoke-is-real-and-redacted',
    file: 'scripts/platform-oauth-refresh-smoke.mjs',
    includes: [
      'Platform OAuth refresh smoke',
      "assertNoPlaceholderSmokeInput(input, 'Platform OAuth refresh smoke')",
      '--input /secure/platform-oauth-refresh-smoke.json',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'defaultSmokeInputName',
      'platform-oauth-refresh-smoke.json',
      'This can refresh the configured platform token, write platform_sync_logs/audit_logs, and call the configured external OAuth token endpoint',
      'No Apple account, redeem code, platform order, Telegram message, git commit, or deployment is changed',
      'PLATFORM_OAUTH_REFRESH_SMOKE_INPUT',
      'PLATFORM_OAUTH_REFRESH_SMOKE_PLATFORM',
      'PLATFORM_OAUTH_REFRESH_SMOKE_REQUIRE_REFRESH_TOKEN',
      'status must be refreshed',
      'tokenRefreshed must be true',
      'log.status must be success',
      'log.syncType must be oauth_token_refresh',
      'log.requestCount must be greater than 0',
      'log.metadata.action must be oauth_token_refresh',
      'log.metadata.externalRequestSent must be true',
      'log.metadata.oauthRefreshConfigFingerprint is required',
      'log.metadata.tokenExpiresAt is required when requireFutureExpiry=true',
      'authorization.hasAccessToken must be true after refresh',
      'authorization.accessTokenTail is required after refresh',
      'authorization.tokenExpiresAt is required when requireFutureExpiry=true',
      '/ops/platforms/${encodeURIComponent(',
      '/oauth/refresh',
      'authorization: `Bearer ${config.adminBearerToken}`',
      'oauth_token_refresh evidence',
      'redactValue',
      'sensitiveKeyPattern'
    ]
  },
  {
    name: 'platform-business-api-smoke-is-real-and-redacted',
    file: 'scripts/platform-business-api-smoke.mjs',
    includes: [
      'Platform business API real smoke',
      "assertNoPlaceholderSmokeInput(input, 'Platform business API smoke')",
      '--input /secure/platform-business-api-smoke.json',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'defaultSmokeInputName',
      'platform-business-api-smoke.json',
      'This can read platform authorization config, write platform_sync_logs/audit_logs, refresh platform tokens, and call the configured external platform business API',
      'It does not commit, push, deploy, send Telegram messages, or modify Apple accounts',
      'requestCount>0, externalRequestSent=true, 2xx httpStatus, operationConfigFingerprint, and responseSuccessEvidence',
      'Secret values are never printed',
      'PLATFORM_BUSINESS_API_SMOKE_ADMIN_BASE_URL',
      'PLATFORM_BUSINESS_API_SMOKE_ADMIN_BEARER_TOKEN',
      'PLATFORM_BUSINESS_API_SMOKE_DISCOVER_OPERATIONS',
      'PLATFORM_BUSINESS_API_SMOKE_REQUIRED_OPERATIONS',
      'PLATFORM_BUSINESS_API_SMOKE_REQUIRE_FULL_COVERAGE',
      'PLATFORM_BUSINESS_API_SMOKE_ALLOW_REQUIRED_OPERATION_OVERRIDE',
      'requiredOperations',
      'requireFullCoverage',
      'allowRequiredOperationOverride',
      'Full coverage required',
      'Required operation override',
      'Coverage boundary: this smoke only proves selected operations',
      'Coverage override active',
      'requireFullCoverage=true requiredOperations must include',
      'requireFullCoverage=true requires every committed platform business operation',
      'Full-auto boundary: do not use this partial smoke alone to close T1706',
      'required platform business API operations missing from this smoke',
      'operations must be a non-empty array when provided',
      'discoverOperations=true found no configured businessApiUrl or businessApiOperations',
      'failed to discover configured platform business API operations',
      'GET',
      '/authorization',
      'operationPayloads',
      'operationMetadata',
      'idempotencyKeys',
      'idempotencyKeyTemplate',
      'has no idempotencyKey and no idempotencyKeyTemplate',
      "smokeSource: 'platform-business-api-smoke'",
      "smokeDiscoverySource: 'platform_authorization'",
      'smokeOperationIndex',
      'Operation ${config.label}: failed',
      'every failed smoke operation',
      'authorization: `Bearer ${config.adminBearerToken}`',
      'log.metadata.action must be platform_business_api',
      'log.metadata.externalRequestSent must be true',
      'log.metadata.responseSuccessEvidence must be present',
      'log.metadata.responseSuccessEvidence.mode must be present',
      'log.metadata.responseSuccessEvidence.field must be present',
      'log.metadata.responseSuccessEvidence.value must be present',
      'log.metadata.operationConfigFingerprint must be present',
      'metadata.operationCode must match requested operation',
      'npm run automation:evidence-status:strict',
      'redactValue',
      'sensitiveKeyPattern'
    ]
  },
  {
    name: 'full-automation-readiness-hard-gate-script',
    file: 'scripts/full-automation-readiness.mjs',
    includes: [
      'Full automation readiness',
      'hard gate for full automation',
      'Env precedence: inherited process env > PROD_ENV_FILE or .env.production > .env',
      'productionEnvFile',
      "process.env.PROD_ENV_FILE || '.env.production'",
      'process.env.FIRST_RELEASE_MODE',
      'overrideLoaded',
      'preservedInheritedCount',
      'FIRST_RELEASE_MODE=full_auto',
      'getAppleWebProcessRole',
      'APPLE_WEB_CHECK_PROCESS_ROLE',
      'scripts/validate-production-env.mjs',
      'VALIDATE_PRODUCTION_ENV_EFFECTIVE',
      'Production Database Diagnostics',
      'scripts/production-database-diagnostics.mjs',
      'prod:db:diagnose',
      "check.title === 'Production Database Diagnostics'",
      "[...check.args, '--json']",
      'scripts/apple-web-worker-runtime-check.mjs',
      "args: ['scripts/apple-web-worker-runtime-check.mjs', '--strict', '--apple-login-page']",
      'getAppleWebRuntimePreflightCheck',
      'docker-compose.apple-worker.yml',
      'apple-web-worker',
      'Dedicated Apple web worker mode is selected',
      'appleWebCurrentProcessConsumesTasks',
      'APPLE_WEB_CHECK_WORKER_ENABLED=true for the dedicated apple-web-worker process',
      'scripts/apple-action-worker-contract-check.mjs',
      'scripts/apple-balance-worker-contract-check.mjs',
      'scripts/automation-evidence-status.mjs',
      'AUTOMATION_EVIDENCE_REQUIRE',
      'Apple Normal Status Evidence Audit',
      'scripts/apple-normal-status-evidence-audit.mjs',
      '`--env-file=${productionEnvFile}`',
      'APPLE_NORMAL_EVIDENCE_AUDIT_STRICT',
      'Do not claim unattended Apple/platform automation',
      'Failed sections and next actions',
      'Operational repair order',
      'jsonMode',
      "process.argv.includes('--json')",
      "check.title === 'Automation Evidence Gate'",
      "[...check.args, '--json']",
      "check.title === 'Production Smoke Input Preflight'",
      'parseSmokeInputJsonChecks',
      'printJsonSummary',
      'failedSections',
      'nextActions',
      'repairSteps',
      'getFailedSections',
      'getNextActions',
      'getOperationalRepairSteps',
      'productionDatabaseChecks',
      'appleWebRuntimeChecks',
      'smokeInputDefaultTargetDir',
      'smokeInputFillPlan',
      'smokeCommand',
      'getSmokeInputFillPlan',
      'smokeInputChecks',
      'getSmokeInputChecks',
      'redactReadinessOutput',
      'outputTail',
      'Do not skip ahead or mark full_auto ready from local-only output',
      'production env',
      'production database connectivity',
      'Apple web worker and exit nodes',
      'production smoke input preflight',
      'Production Smoke Input Preflight',
      'scripts/full-automation-smoke-inputs-init.mjs',
      'scripts/full-automation-smoke-inputs-plan.mjs',
      'scripts/full-automation-smoke-inputs-check.mjs',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'advisory: true',
      'this advisory check does not change the hard gate',
      'npm run automation:smoke-inputs:init',
      'npm run automation:smoke-inputs:plan',
      'npm run automation:smoke-inputs-check',
      'missing files, placeholder values, partial Apple action coverage, and missing platform order/delivery/refund coverage',
      'Apple status real smoke rehearsal',
      'scripts/fixtures/apple-status-smoke.example.json',
      'npm run apple-status:real-smoke -- --input /secure/apple-status-smoke.json',
      'Apple status queued task smoke',
      'scripts/fixtures/apple-status-task-smoke.example.json',
      'npm run apple-status:task-smoke -- --input /secure/apple-status-task-smoke.json',
      'Apple action executor',
      'Apple action executor protocol contract passed; this only proves the command can start and returns valid JSON.',
      'It does not prove Apple topup, cancel_subscription, change_phone, change_security, or check_renewal actions are production-ready.',
      'Apple action queued task smoke',
      'scripts/fixtures/apple-action-task-smoke.example.json',
      'npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json',
      'APPLE_ACTION_WORKER_*_RECIPE_JSON',
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true',
      'confirmTopupAutomation=true',
      'For T1702/full_auto closure',
      'requireFullCoverage=true',
      'allowDestructiveActions=true',
      'Apple balance executor',
      'Apple balance executor protocol contract passed; this only proves the command can start and returns valid JSON.',
      'It does not prove real Apple balance page read is production-ready.',
      'Apple balance queued task smoke',
      'scripts/fixtures/apple-balance-task-smoke.example.json',
      'npm run apple-balance:task-smoke -- --input /secure/apple-balance-task-smoke.json',
      'Apple real smoke rehearsal',
      'scripts/fixtures/apple-worker-smoke.example.json',
      'npm run apple-workers:real-smoke -- --input /secure/apple-worker-smoke.json',
      'Platform OAuth refresh smoke rehearsal',
      'scripts/fixtures/platform-oauth-refresh-smoke.example.json',
      'npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json',
      'oauth_token_refresh log path',
      'Platform business API real smoke rehearsal',
      'scripts/fixtures/platform-business-api-smoke.example.json',
      'npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json',
      'for every required platform operation',
      'discoverOperations=true',
      'requireFullCoverage=true',
      'order_sync, delivery_push, and refund_query',
      'allowRequiredOperationOverride=true',
      'automation:evidence-status:strict',
      'current production evidence',
      'platform OAuth refresh, and platform business API evidence',
      'automationEvidenceChecks',
      'parseProductionDatabaseJsonChecks',
      'check.nextActions',
      'parseAutomationEvidenceJsonChecks',
      'parseAutomationEvidenceChecks',
      'nextActions',
      'parseAppleWebRuntimeJsonChecks',
      'historical normal Apple IDs',
      'full_auto switch',
      'getFailedCheckNextAction',
      'apple-web:runtime-check -- --strict --apple-login-page',
      'apple-action:contract-check -- --strict',
      'apple-balance:contract-check -- --strict',
      'automation:evidence-status:strict'
    ]
  },
  {
    name: 'full-automation-readiness-dedicated-worker-docs',
    file: 'docs/DEPLOYMENT.md',
    includes: [
      'npm run automation:full-ready',
      '专用 Apple Worker 模式下会进入 `apple-web-worker` 容器执行运行时预检',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true',
      'APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker',
      'docker-compose.apple-worker.yml',
      'npm run apple-web:runtime-check -- --strict --apple-login-page'
    ]
  },
  {
    name: 'apple-web-worker-docs-do-not-recommend-disabling-default-worker',
    file: 'docs/APPLE_ID_WEB_CHECK_WORKER.md',
    includes: [
      '第二阶段已接入默认开启的第一版真实 Worker',
      '生产环境默认允许 Apple Worker 消费任务',
      '由任务等待 Worker、返回 `manual_required` 或转人工处理',
      '不能通过关闭 Worker、系统快照或人工备注把 Apple 官网检测伪造成成功',
      '专用 Worker 容器本身必须保持 `APPLE_WEB_CHECK_WORKER_ENABLED=true`'
    ],
    excludes: ['应临时显式设置 `APPLE_WEB_CHECK_WORKER_ENABLED=false`']
  },
  {
    name: 'production-database-diagnostics-json-mode',
    file: 'scripts/production-database-diagnostics.mjs',
    includes: [
      "process.argv.includes('--json')",
      'printJsonSummary',
      'databaseTarget',
      'database_url',
      'dns_lookup',
      'tcp_connect',
      'prisma_select_1',
      'nextActions',
      'checks',
      'sanitizeMessage',
      'redactUrl'
    ]
  },
  {
    name: 'apple-web-runtime-check-managed-exit-and-next-actions',
    file: 'scripts/apple-web-worker-runtime-check.mjs',
    includes: [
      "loadEnvFile('.env')",
      "loadEnvFile('.env.production', { overrideLoaded: true })",
      "envPrecedence: 'inherited process env > .env.production > .env'",
      'envFiles: envLoadReports',
      'preservedInheritedCount',
      'const managedExitConfigured = Boolean(proxyServer || singBoxApiUrl)',
      "managedExitConfigured ? 'normal' : 'warning'",
      '将依赖 sing-box / sidecar 控制 Apple 出口',
      '将使用 Playwright proxy server 作为 Apple 出口',
      'fetchWithTimeout',
      'addSingBoxSidecarCheck',
      "method: 'GET'",
      '`/proxies/${encodeURIComponent(singBoxSelector)}`',
      'apiUrlMasked: maskUrl(singBoxApiUrl)',
      '已连通 sing-box 控制端并读取 selector=${singBoxSelector}',
      'sing-box 控制端返回 HTTP ${httpStatus}',
      '确认 APPLE_WEB_CHECK_SING_BOX_API_SECRET 与 sidecar 控制端鉴权一致。',
      'nextActions',
      '配置 APPLE_WEB_CHECK_PROXY_SERVER，或配置 APPLE_WEB_CHECK_SING_BOX_API_URL',
      '配置 APPLE_WEB_CHECK_GATEWAY_REGIONS，例如 US 或 MY,US',
      'gatewayRegions.length > 0 && !gatewayRegions.includes(country)',
      '出口国家 ${country} 不在 APPLE_WEB_CHECK_GATEWAY_REGIONS=${gatewayRegions.join',
      'full_auto 验收不要使用 --no-ip-check'
    ],
    excludes: [
      "proxyServer ? 'normal' : 'warning',",
      "singBoxApiUrl ? 'normal' : 'warning',",
      "expectedCountry ? (gatewayRegions.includes(expectedCountry) ? 'normal' : 'error') : 'warning'"
    ]
  },
  {
    name: 'full-auto-production-env-requires-worker-config',
    file: 'scripts/validate-production-env.mjs',
    includes: [
      'localRuntimeAllowedKeys',
      'VALIDATE_PRODUCTION_ENV_EFFECTIVE',
      'applyProcessEnvOverrides',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED',
      'APPLE_WEB_CHECK_PROCESS_ROLE',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true with APPLE_WEB_CHECK_WORKER_ENABLED=true requires APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker',
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_WORKER_ENABLED=true or APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true',
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_PROXY_SERVER or APPLE_WEB_CHECK_SING_BOX_API_URL',
      "assertFullAutoValue(errors, env, 'APPLE_WEB_CHECK_GATEWAY_REGIONS')",
      "assertFullAutoNotDisabled(errors, env, 'APPLE_ACTION_WORKER_DISABLED')",
      "assertFullAutoNotDisabled(errors, env, 'APPLE_BALANCE_WORKER_DISABLED')",
      "assertFullAutoValue(errors, env, 'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE')",
      "assertFullAutoValue(errors, env, 'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT')",
      "assertOptionalBoolean(errors, env, 'APPLE_ACTION_WORKER_DISABLED')",
      "assertOptionalBoolean(errors, env, 'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES')",
      "assertOptionalBoolean(errors, env, 'APPLE_BALANCE_WORKER_DISABLED')",
      "assertOptionalJsonStringArray(errors, env, 'APPLE_ACTION_WORKER_ARGS')",
      "assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON')",
      "assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON')",
      "assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON')",
      "assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON')",
      "assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON')",
      "assertOptionalBoolean(errors, env, 'ID_BUSINESS_V2_APPLE_WORKER_ENABLED')",
      "assertOptionalPositiveInteger(errors, env, 'ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS')",
      "assertOptionalPositiveAmount(errors, env, 'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE')",
      "assertOptionalPositiveAmount(errors, env, 'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT')",
      "assertOptionalJsonStringArray(errors, env, 'APPLE_BALANCE_WORKER_ARGS')",
      'assertOptionalAppleOfficialHttpsUrl',
      'APPLE_WEB_CHECK_SIGN_IN_URL',
      'APPLE_ACTION_WORKER_SIGN_IN_URL',
      'APPLE_ACTION_WORKER_CHECK_RENEWAL_URL',
      'APPLE_BALANCE_WORKER_SIGN_IN_URL',
      'APPLE_BALANCE_WORKER_BALANCE_URL',
      'APPLE_GIFT_CARD_BALANCE_QUERY_URL',
      'must point to an Apple official HTTPS URL',
      'assertOptionalSmokeInputDir',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'must be an absolute secure directory path',
      'must live outside the application repository',
      'must not use /tmp in production',
      'example\\.(com|net|org)',
      '0\\.0\\.0\\.0',
      '\\[::1\\]|::1',
      '\\.test(?::|\\/|$)',
      '\\.invalid(?::|\\/|$)'
    ]
  },
  {
    name: 'production-domain-setter-rejects-placeholder-values',
    file: 'scripts/set-production-domain.mjs',
    includes: [
      'weakValuePattern',
      'assertProductionDomainValue',
      'must be a real production domain, not a placeholder or local-only value',
      'example\\.(com|net|org)',
      '0\\.0\\.0\\.0',
      '\\[::1\\]|::1',
      '\\.test(?::|\\/|$)',
      '\\.invalid(?::|\\/|$)',
      'https://admin.company.com',
      'https://api.company.com'
    ],
    excludes: ['https://admin.example.com', 'https://api.example.com']
  },
  {
    name: 'production-env-review-uses-strict-placeholder-values',
    file: 'scripts/production-env-review.mjs',
    includes: [
      'weakValuePattern',
      'placeholderPattern',
      'example\\.(com|net|org)',
      '0\\.0\\.0\\.0',
      '\\[::1\\]|::1',
      '\\.test(?::|\\/|$)',
      '\\.invalid(?::|\\/|$)',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      "return { status: 'default', value: '/secure' }",
      'Automation runtime values',
      'automationRuntimeKeys',
      'automationEndpointKeys',
      'APPLE_WEB_CHECK_WORKER_ENABLED',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED',
      'APPLE_WEB_CHECK_PROCESS_ROLE',
      'APPLE_WEB_CHECK_GATEWAY_REGIONS',
      'APPLE_ACTION_WORKER_COMMAND',
      'APPLE_BALANCE_WORKER_COMMAND',
      'APPLE_WEB_CHECK_PROXY_SERVER',
      'APPLE_WEB_CHECK_SING_BOX_API_URL',
      "return { status: 'configured', detail: 'set; value hidden' }",
      'needs-real-value'
    ]
  },
  {
    name: 'production-env-init-rejects-explicit-placeholder-domains',
    file: 'scripts/init-production-env.mjs',
    includes: [
      'weakValuePattern',
      'assertExplicitProductionUrl',
      'args.has(key)',
      "key === 'cors-origin' ? value.split(',') : [value]",
      'must be a real production domain, not a placeholder or local-only value',
      'example\\.(com|net|org)',
      '0\\.0\\.0\\.0',
      '\\[::1\\]|::1',
      '\\.test(?::|\\/|$)',
      '\\.invalid(?::|\\/|$)'
    ]
  },
  {
    name: 'set-production-release-mode-refuses-unvalidated-full-auto',
    file: 'scripts/set-production-release-mode.mjs',
    includes: [
      'validateCandidateFullAuto',
      'validateCandidateEnvPrerequisites',
      'validateCandidateReadiness',
      'parseEnvContent',
      'scripts/validate-production-env.mjs',
      'scripts/full-automation-readiness.mjs',
      '--json',
      'PROD_ENV_FILE',
      'VALIDATE_PRODUCTION_ENV_EFFECTIVE',
      'Refusing to set FIRST_RELEASE_MODE=full_auto because the candidate production env does not pass full-auto prerequisites.',
      'Refusing to set FIRST_RELEASE_MODE=full_auto because automation:full-ready did not pass for the candidate production env.',
      'APPLE_ACTION_WORKER_*',
      'APPLE_BALANCE_WORKER_*',
      'Fix every failed readiness section in the production or production-equivalent environment'
    ]
  },
  {
    name: 'full-auto-api-runtime-requires-worker-config',
    file: 'apps/api/src/config/env.validation.ts',
    includes: [
      'assertFullAutoProductionConfig',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED',
      'APPLE_WEB_CHECK_PROCESS_ROLE',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true with APPLE_WEB_CHECK_WORKER_ENABLED=true requires APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker',
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_WORKER_ENABLED=true or APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true',
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_PROXY_SERVER or APPLE_WEB_CHECK_SING_BOX_API_URL',
      'APPLE_WEB_CHECK_GATEWAY_REGIONS',
      'APPLE_ACTION_WORKER_COMMAND',
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES',
      'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
      'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON',
      'ID_BUSINESS_V2_APPLE_WORKER_ENABLED',
      'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE',
      'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT',
      'assertOptionalPositiveAmount',
      'APPLE_BALANCE_WORKER_COMMAND',
      'assertJsonObjectString',
      'assertAppleOfficialHttpsUrl',
      'productionUnsafeValuePattern',
      'assertProductionPublicUrl',
      'APP_PUBLIC_URL',
      'must use https:// in production',
      'must be configured with a production-safe value',
      'assertProductionSmokeInputDir',
      'FULL_AUTOMATION_SMOKE_INPUT_DIR',
      'must be an absolute secure directory path in production',
      'must live outside the application repository',
      'must not use a temporary directory in production',
      'example\\.(com|net|org)',
      '0\\.0\\.0\\.0',
      '\\[::1\\]|::1',
      '\\.test(?::|\\/|$)',
      '\\.invalid(?::|\\/|$)',
      'APPLE_WEB_CHECK_SIGN_IN_URL',
      'APPLE_ACTION_WORKER_SIGN_IN_URL',
      'APPLE_ACTION_WORKER_CHECK_RENEWAL_URL',
      'APPLE_BALANCE_WORKER_SIGN_IN_URL',
      'APPLE_BALANCE_WORKER_BALANCE_URL',
      'APPLE_GIFT_CARD_BALANCE_QUERY_URL',
      'must point to an Apple official HTTPS URL'
    ]
  },
  {
    name: 'full-auto-production-env-documents-worker-config-boundary',
    file: 'docs/TASKS.md',
    includes: [
      'T1781',
      'full_auto',
      'APPLE_WEB_CHECK_WORKER_ENABLED=true',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true',
      'APPLE_WEB_CHECK_PROCESS_ROLE=api|dedicated_worker',
      'APPLE_ACTION_WORKER_COMMAND',
      'APPLE_BALANCE_WORKER_COMMAND',
      '不能替代 `apple-web:runtime-check`',
      'automation:evidence-status:strict',
      'requireFullCoverage'
    ]
  },
  {
    name: 'roadmap-documents-current-automation-boundary',
    file: 'docs/ROADMAP_TO_LAUNCH.md',
    includes: [
      '状态检测 Worker、余额 Worker 桥接、动作 Worker 桥接和证据门禁已接入',
      '缺 Apple 官网页面证据时会转人工/失败',
      '生产出口节点、执行器和 `automation:evidence-status:strict` 证据验收',
      '平台 OAuth refresh',
      '真实 Ping 和业务 API Adapter 配置已接入',
      '真实订单、发货、退款 API 仍需逐平台凭据和平台文档联调'
    ],
    excludes: ['真实 Worker 未接入']
  },
  {
    name: 'tasks-documents-current-worker-and-data-boundary',
    file: 'docs/TASKS.md',
    includes: [
      'T0804 实现可配置 Apple 余额 Worker 和系统快照兜底',
      'T0806 接入充值处理 Worker 桥接和人工兜底',
      'T0807 接入取消订阅 Worker 桥接和人工兜底',
      'T0808 接入修改手机号/密保 Worker 桥接和人工兜底',
      '其他未接执行器的模块不允许创建任务台账',
      '未配置、连接失败或缺生产证据时显示 warning/error，不会写成成功',
      '授权配置/OAuth 发起回调入口',
      '平台 OAuth refresh 和平台业务 API 操作模板'
    ],
    excludes: [
      '实现系统余额快照任务占位',
      '充值处理任务占位',
      '取消订阅任务占位',
      '修改手机号/密保任务占位'
    ]
  },
  {
    name: 'platform-business-api-documented',
    file: 'docs/API.md',
    includes: [
      'POST /api/ops/platforms/:platform/business-api',
      'businessApiUrl',
      'businessApiOperations',
      'businessApiOperationEvidence',
      'businessApiRequiredOperations',
      'businessApiMissingRequiredOperations',
      'businessApiRequiredOperationCoveragePassed',
      'operationConfigFingerprint',
      'externalRequestSent=true',
      'requiredOperations',
      'responseSuccessEvidence',
      '当前模板/鉴权/签名配置指纹',
      'operation',
      'business_api_url_template_missing_values',
      'business_api_url_template_invalid',
      'business_api_idempotency_duplicate_success',
      '未再次请求外部平台',
      'business_api_idempotency_template_missing_values',
      'business_api_idempotency_template_invalid',
      'payloadTemplate',
      'requestHeadersTemplate',
      'business_api_header_template_missing_values',
      'business_api_header_template_invalid',
      'apiSignaturePayloadTemplate',
      'apiSignatureDigestEncoding',
      'api_signature_template_invalid',
      'GET` 会把模板对象编码到 URL query',
      'responseSuccessPath',
      '未配置 `responseSuccessValues` / `responseSuccessCodes` 时只接受',
      '业务 API 未配置',
      '示例域名会在执行前被后端拦截',
      'business_api_template_missing_values',
      '回执字段缺失',
      '缺少标准成功证据',
      '不会把业务 API 未配置、示例 URL、模板缺失数据、URL 配置错误、幂等重复拦截、请求头配置错误、签名配置错误、回执结构不符、无成功证据或平台失败回执伪造成成功'
    ]
  },
  {
    name: 'platform-oauth-refresh-is-real-executor',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'refreshPlatformOAuthToken',
      'refreshExpiringPlatformOAuthTokens',
      'exchangePlatformOAuthRefreshToken',
      'PlatformExternalRequestBlockedBeforeHttpError',
      'blockedBeforeHttp ? 0 : 1',
      'externalRequestSent: !blockedBeforeHttp',
      'getPlatformOAuthRefreshConfigFingerprint',
      'oauthRefreshConfigFingerprint',
      'PLATFORM_OAUTH_AUTO_REFRESH_THRESHOLD_MS',
      "body.set('grant_type', 'refresh_token')",
      "syncType: 'oauth_token_refresh'",
      'platform refreshToken is required before OAuth token refresh'
    ]
  },
  {
    name: 'platform-oauth-refresh-smoke-documented',
    file: 'docs/API.md',
    includes: [
      'npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json',
      'scripts/fixtures/platform-oauth-refresh-smoke.example.json',
      'status=refreshed',
      'tokenRefreshed=true',
      'requireRefreshToken=true',
      'metadata.action=oauth_token_refresh',
      'oauthRefreshConfigFingerprint',
      '当前 `oauthRefreshConfigFingerprint`',
      '旧指纹日志和 `requestCount=0` 日志不能纳入 full automation 判断',
      'oauth_token_refresh',
      '不会请求 Apple、发送 Telegram、调用平台订单/发货/退款业务 API、提交代码或部署'
    ]
  },
  {
    name: 'platform-oauth-placeholder-urls-blocked-before-execution',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'placeholder_oauth_authorization_url',
      'placeholder_oauth_token_url',
      'OAuth 发起已拦截',
      'OAuth Token 交换已拦截',
      'OAuth Token 刷新已拦截',
      'getPlatformExecutionUrlBlockReason'
    ]
  },
  {
    name: 'platform-oauth-start-and-callback-are-not-api-evidence',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      "syncType: 'oauth_start'",
      "syncType: 'oauth_callback'",
      'requestCount: 0',
      "syncType: 'oauth_token_exchange'",
      'requestCount: 1',
      'tokenExchanged'
    ]
  },
  {
    name: 'platform-oauth-refresh-route-exists',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: [
      "@Post('platforms/:platform/oauth/refresh')",
      "@Post('platforms/oauth/refresh-expiring')",
      'refreshPlatformOAuthToken',
      'refreshExpiringPlatformOAuthTokens'
    ]
  },
  {
    name: 'platform-oauth-refresh-admin-button-exists',
    file: 'apps/admin/src/views/system/PlatformStatusView.vue',
    includes: [
      '刷新 Token',
      '刷新临期 Token',
      '示例域名只能作为草稿',
      'startOAuthFromRow',
      'startPlatformOAuth',
      'OAuth 授权链接已生成并打开；这一步未取得 Token',
      '平台回调并成功换取 Token 后才算授权完成',
      '请先补齐 OAuth 模式、App Key、授权 URL 和 Token URL',
      'refreshOAuthToken',
      'refreshExpiringOAuthTokens',
      'refreshPlatformOAuthToken',
      'refreshExpiringPlatformOAuthTokens'
    ],
    excludes: [
      'reauthorizePlatform(',
      "ElMessage.success('已生成真实 OAuth 授权链接",
      "ElMessage.success('已生成 OAuth 授权链接"
    ]
  },
  {
    name: 'platform-oauth-callback-signature-is-real-verification',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'verifyPlatformOAuthCallbackSignature',
      'callbackSignatureMode',
      'callbackSignatureLocation',
      'PLATFORM_OAUTH_CALLBACK_SIGNATURE_TOLERANCE_MS',
      'buildNormalizedCallbackQuery',
      'safeEqualSignature',
      'OAuth Token 交换已拦截',
      'timingSafeEqual',
      "syncType: 'oauth_callback'",
      'OAuth 回调签名不匹配'
    ]
  },
  {
    name: 'platform-oauth-callback-controller-passes-query-and-headers',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: [
      "@Get('platforms/:platform/oauth/callback')",
      '@Headers() headers',
      '@Query() query',
      'query,',
      'headers'
    ]
  },
  {
    name: 'platform-oauth-callback-signature-visible-in-admin',
    file: 'apps/admin/src/views/system/PlatformStatusView.vue',
    includes: [
      '回调验签',
      'callbackSignatureMode',
      'callbackSignatureLocation',
      'callbackSignatureName',
      'callbackTimestampName'
    ]
  },
  {
    name: 'platform-oauth-callback-signature-documented',
    file: 'docs/API.md',
    includes: [
      'callbackSignatureMode=hmac_sha256',
      'Header 或 Query',
      '时间戳超过 5 分钟',
      '不会请求示例 token endpoint'
    ]
  },
  {
    name: 'apple-web-runtime-diagnostics-route-exists',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: ["@Get('apple-web-runtime')", 'appleWebRuntimeDiagnostics']
  },
  {
    name: 'apple-web-runtime-diagnostics-does-not-fake-readiness',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'appleWebRuntimeDiagnostics',
      'release_mode',
      'getFirstReleaseMode',
      'FIRST_RELEASE_MODE=semi_auto',
      '不能宣称 unattended full automation',
      'inspectPlaywrightRuntime',
      'dedicatedWorkerEnabled',
      'processRole',
      'currentProcessConsumesTasks',
      'workerConsumerConfigured',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true',
      'APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker requires APPLE_WEB_CHECK_WORKER_ENABLED=true',
      '消费声明存在冲突',
      '专用 Apple Web Worker 消费',
      'playwright_chromium',
      'proxy_or_sidecar',
      'inspectAppleWebSingBoxSidecar',
      'singBoxApiReachable',
      'singBoxApiHttpStatus',
      'singBoxApiProbeMessage',
      'const singBoxSidecarConfigurationOk =',
      '(proxyConfigured || singBoxSidecarProbe.reachable) && singBoxSidecarConfigurationOk',
      '`/proxies/${encodeURIComponent(selector)}`',
      'sing-box 控制端鉴权失败',
      'sing-box 配置文件存在，但未配置 APPLE_WEB_CHECK_SING_BOX_API_URL 或 APPLE_WEB_CHECK_PROXY_SERVER；不能当成 full_auto 可控出口',
      'session_dir',
      'production_verification',
      'pathWritable',
      'APPLE_WEB_CHECK_SESSION_DIR',
      'productionVerification',
      'evidenceRequiredAfter',
      'workerConfigFingerprint',
      'getAppleWebWorkerConfigFingerprint',
      '当前 Apple 节点配置之后',
      'getAppleWebProductionVerificationRequiredAfter',
      'finishedAt: { gte: evidenceRequiredAfter }',
      'apple_web_worker',
      'applePageEvidence',
      '旧配置证据',
      '不会伪造官网检测成功',
      '未声明任何 Apple 官网检查任务消费者'
    ]
  },
  {
    name: 'apple-status-writeback-requires-official-page-evidence',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      "taskType === 'check_status'",
      'getAppleWebStatusPageEvidence',
      'check_status result requires applePageEvidence from an Apple official page',
      'normalizeAppleOfficialEvidenceUrl',
      "url.protocol !== 'https:'",
      'normalizeEvidenceTimestamp',
      'shouldWriteAppleAccountStatusFromAutomationResult',
      "status === 'success' || status === 'need_review'"
    ]
  },
  {
    name: 'apple-automation-result-writeback-requires-explicit-status',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      'requestedStatus === undefined',
      'automation task result status is required',
      'parseWritableStatus(requestedStatus)'
    ]
  },
  {
    name: 'apple-automation-result-writeback-types-require-status',
    file: 'apps/admin/src/api/system.ts',
    includes: [
      'export interface WriteAppleAutomationTaskResultPayload',
      "status: Extract<AutomationTaskStatus, 'success' | 'failed' | 'need_review'>"
    ]
  },
  {
    name: 'apple-account-status-check-create-requires-official-page-evidence',
    file: 'apps/api/src/apple-account-status-checks/apple-account-status-checks.service.ts',
    includes: [
      'normalizeApplePageEvidence',
      'applePageEvidence from an Apple official page is required for status check',
      'applePageEvidence.pageUrl must be an Apple official page URL',
      'applePageEvidence.checkedAt must be a valid timestamp',
      'applePageEvidence.pageSummary is required',
      'normalizeAppleOfficialEvidenceUrl',
      'rejectCredentialPage',
      'isAppleCredentialPageUrl',
      "url.protocol !== 'https:'",
      'apple.com'
    ]
  },
  {
    name: 'apple-account-direct-normal-restore-blocked',
    file: 'apps/api/src/apple-accounts/apple-accounts.service.ts',
    includes: [
      'assertDirectNormalStatusUpdateAllowed',
      "nextStatus !== 'normal'",
      "currentStatus === 'normal'",
      'Apple ID 状态从异常恢复正常必须通过状态检测或 Apple 官网 Worker 写入'
    ]
  },
  {
    name: 'apple-account-initial-normal-blocked',
    file: 'apps/api/src/apple-accounts/apple-accounts.service.ts',
    includes: [
      'parseInitialStatus',
      "this.parseInitialStatus(dto.status) ?? 'unknown'",
      "this.parseInitialStatus(item.data.status) ?? 'unknown'",
      "status === 'normal'",
      'New Apple ID cannot be marked normal without Apple official page evidence'
    ]
  },
  {
    name: 'apple-account-db-default-is-unknown',
    file: 'apps/api/prisma/schema.prisma',
    includes: ['status                 AppleAccountStatus        @default(unknown)'],
    excludes: ['status                 AppleAccountStatus        @default(normal)']
  },
  {
    name: 'apple-account-db-default-migration-exists',
    file: 'apps/api/prisma/migrations/20260701054500_apple_account_default_unknown/migration.sql',
    includes: ['ALTER TABLE "apple_accounts" ALTER COLUMN "status" SET DEFAULT \'unknown\''],
    excludes: ["DEFAULT 'normal'"]
  },
  {
    name: 'apple-acceptance-business-does-not-create-fake-normal-account',
    file: 'scripts/acceptance-business-workflows.mjs',
    includes: [
      "status: 'unknown'",
      'Unknown Apple account should not be available for matching',
      'status-boundary-only'
    ],
    excludes: ["status: 'normal'"]
  },
  {
    name: 'apple-acceptance-sensitive-does-not-create-fake-normal-account',
    file: 'scripts/acceptance-sensitive-security.mjs',
    includes: ["status: 'unknown'"],
    excludes: ["status: 'normal'"]
  },
  {
    name: 'apple-normal-evidence-audit-script-exists',
    file: 'scripts/apple-normal-status-evidence-audit.mjs',
    includes: [
      'Mode: read-only',
      "status: 'normal'",
      'Apple官网证据',
      'applePageEvidence',
      "url.protocol !== 'https:'",
      'isAppleCredentialPageUrl',
      'needsReviewCount',
      'maskAppleId'
    ],
    excludes: ['appleAccount.update', 'appleAccount.updateMany', "status: 'unknown'"]
  },
  {
    name: 'apple-normal-evidence-audit-package-script',
    file: 'package.json',
    includes: [
      '"apple:normal-evidence-audit": "node scripts/apple-normal-status-evidence-audit.mjs"'
    ]
  },
  {
    name: 'apple-normal-evidence-audit-documented',
    file: 'docs/API.md',
    includes: [
      'npm run apple:normal-evidence-audit -- --strict',
      '只读扫描当前 `status=normal`',
      '不会修改数据'
    ]
  },
  {
    name: 'apple-account-admin-normal-restore-disabled',
    file: 'apps/admin/src/views/apple/AppleAccountsView.vue',
    includes: [
      'accountFormStatusOptions',
      'statusRestoreNeedsOfficialEvidence',
      ':disabled="item.disabled"',
      '异常账号恢复正常必须通过状态检测或 Apple 官网 Worker 写入'
    ]
  },
  {
    name: 'apple-account-admin-new-account-defaults-unknown',
    file: 'apps/admin/src/views/apple/AppleAccountsView.vue',
    includes: [
      "status: 'unknown' as AppleAccount['status']",
      "form.status = 'unknown'",
      'newAccountNormalNeedsOfficialEvidence',
      '新账号不能直接标记正常',
      'Apple ID 已保存为未知状态；正常状态需通过官网检测或 Apple 官网 Worker 写入'
    ],
    excludes: ["form.status = 'normal'"]
  },
  {
    name: 'apple-order-matching-unknown-status-is-not-available',
    file: 'apps/api/src/apple-orders/apple-orders.service.ts',
    includes: [
      "account.status === 'need_verify'",
      "account.status !== 'normal'",
      "availability: 'unavailable'",
      '账号状态不可用'
    ]
  },
  {
    name: 'apple-order-matching-unknown-status-tested',
    file: 'apps/api/src/apple-orders/apple-orders.service.spec.ts',
    includes: [
      'does not match unknown Apple ID accounts as available',
      "status: 'unknown'",
      "expect(evaluation.availability).toBe('unavailable')",
      "expect(evaluation.reason).toBe('账号状态不可用：unknown')"
    ]
  },
  {
    name: 'apple-account-status-check-admin-form-requires-official-page-evidence',
    file: 'apps/admin/src/views/apple/AppleAccountsView.vue',
    includes: [
      'Apple 官网页面 URL',
      'Apple 页面证据摘要',
      'applePageEvidence',
      'applePageCheckedAt',
      'https://account.apple.com/account/manage',
      '非 Apple 官方 URL、缺检测时间或缺页面摘要会被拒绝',
      '状态只能由 Apple 官网 Worker 或带官网页面证据的人工检测确认',
      '状态检测已保存，并已校验 Apple 官网证据'
    ],
    excludes: ["ElMessage.success('状态检测已保存')", '看这个 ID 现在能不能正常使用']
  },
  {
    name: 'apple-status-batch-create-toast-does-not-fake-normal',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      '勾选 ID 后发起 Apple 官网 Worker',
      '检测；缺出口或需验证时转人工，完成前不代表状态正常',
      '缺出口或需验证时转人工，完成前不代表状态正常',
      '批量官网状态检测任务已创建，等待 Apple 官网 Worker 或人工确认；完成前不代表状态正常',
      'ElMessage.info('
    ],
    excludes: [
      '勾选 ID 后直接检测，结果回到本页表格',
      "ElMessage.success('批量状态查询已创建，结果表会自动刷新')"
    ]
  },
  {
    name: 'apple-account-status-check-api-documented',
    file: 'docs/API.md',
    includes: [
      'POST /api/apple/accounts/:accountId/status-checks',
      '未传状态时默认写 `unknown`',
      '显式提交 `status=normal` 会被拒绝',
      '只有 `status=normal` 的 Apple ID 才能被匹配为可用',
      'applePageEvidence.pageUrl',
      'checkedAt',
      '非 Apple 官方 URL 会被拒绝'
    ]
  },
  {
    name: 'apple-web-runtime-diagnostics-visible-in-admin',
    file: 'apps/admin/src/views/system/CapabilityMatrixView.vue',
    includes: [
      'Apple 运行时诊断',
      'opsApi.appleWebRuntime()',
      'playwright_chromium',
      'proxy_or_sidecar',
      'session_dir',
      'production_verification',
      'formatAppleWebWorkerConfigFingerprint'
    ]
  },
  {
    name: 'ops-monitor-full-readiness-apple-exit-does-not-count-sing-box-config-file',
    file: 'apps/admin/src/views/system/OpsMonitorView.vue',
    includes: [
      'appleWebManagedExitConfigured',
      'appleWebSingBoxReady',
      '!webRuntime.config.singBoxApiConfigured || webRuntime.config.singBoxApiReachable',
      'appleWebGatewayConfigured',
      'sing-box API 不可达',
      '单独存在 sing-box 配置文件不能算 full_auto 出口'
    ],
    excludes: [
      'webRuntime.config.proxyConfigured ||\n          webRuntime.config.singBoxApiConfigured ||\n          webRuntime.config.singBoxConfigExists'
    ]
  },
  {
    name: 'ops-monitor-full-readiness-apple-worker-uses-consumer-declaration',
    file: 'apps/admin/src/views/system/OpsMonitorView.vue',
    includes: [
      'formatAppleWebWorkerConsumerSummary',
      'appleWebWorkerConsumerReady',
      'webRuntime.workerConsumerConfigured',
      "getDiagnosticCheck(webRuntime.checks, 'worker_enabled')?.status !== 'error'",
      'appleWebWorkerRuntimeReady',
      '专用 Worker 消费'
    ],
    excludes: [
      "formatToggle(appleWebRuntime?.workerEnabled, '已开启', '未开启')",
      'webRuntime?.workerEnabled &&\n          webRuntime.config.playwrightPackageAvailable'
    ]
  },
  {
    name: 'apple-web-runtime-diagnostics-documented',
    file: 'docs/API.md',
    includes: [
      'GET /api/ops/apple-web-runtime',
      'Playwright',
      '会话目录',
      '当前 Apple 节点配置之后',
      'workerConfigFingerprint',
      '旧运行时配置',
      '不会触发 Apple 登录'
    ]
  },
  {
    name: 'apple-action-runtime-diagnostics-route-exists',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: ["@Get('apple-action-runtime')", 'appleActionRuntimeDiagnostics']
  },
  {
    name: 'apple-action-runtime-diagnostics-does-not-fake-readiness',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'appleActionRuntimeDiagnostics',
      'APPLE_ACTION_WORKER_COMMAND',
      'APPLE_ACTION_WORKER_ARGS',
      'contract_check_required',
      'production_verification',
      'productionVerificationByTaskType',
      'getAppleActionProductionVerificationByTaskType',
      'getAppleActionProductionVerificationStatus',
      'getAppleWorkerCommandConfigFingerprint',
      'getAppleActionWorkerFingerprintSource',
      'recipeHashes',
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES',
      'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
      'workerConfigFingerprint',
      '当前执行器配置指纹',
      'verifiedTaskCount',
      'requiredTaskCount',
      'missingTaskTypes',
      'getAppleActionWorkerVerificationPayload',
      'isAppleOfficialEvidenceUrl',
      'apple_action_worker',
      'workerStatus',
      'applePageEvidence',
      'actionType !== taskType',
      'completedAt',
      '不能把脚本配置或合同检查当成真实 Apple 页面动作已完成',
      '不会伪造成功'
    ]
  },
  {
    name: 'apple-worker-command-fingerprint-includes-runtime-inputs',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      'fingerprintSource: this.getAppleActionWorkerFingerprintSource()',
      'fingerprintSource: this.getAppleBalanceWorkerFingerprintSource()',
      'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
      'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON',
      'APPLE_BALANCE_WORKER_BALANCE_SELECTOR',
      'fingerprintSource: config.fingerprintSource ?? null'
    ]
  },
  {
    name: 'automation-evidence-worker-fingerprint-includes-runtime-inputs',
    file: 'scripts/automation-evidence-status.mjs',
    includes: [
      'getAppleActionWorkerFingerprintSource',
      'getAppleBalanceWorkerFingerprintSource',
      'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
      'APPLE_BALANCE_WORKER_BALANCE_SELECTOR',
      'fingerprintSource'
    ]
  },
  {
    name: 'apple-action-runtime-diagnostics-visible-in-admin',
    file: 'apps/admin/src/views/system/CapabilityMatrixView.vue',
    includes: [
      'Apple 动作 Worker',
      'opsApi.appleActionRuntime()',
      'action_worker_command',
      'action_worker_args',
      'contract_check_required',
      'production_verification',
      'productionVerificationByTaskType',
      '逐动作证据'
    ]
  },
  {
    name: 'apple-action-runtime-diagnostics-documented',
    file: 'docs/API.md',
    includes: [
      'GET /api/ops/apple-action-runtime',
      'APPLE_ACTION_WORKER_COMMAND',
      'apple_action_worker',
      'productionVerificationByTaskType',
      '只有 5 类动作都各自存在当前执行器配置下的真实 Apple 页面成功证据',
      '不会触发 Apple 登录',
      '不会解密 Apple ID 密码'
    ]
  },
  {
    name: 'apple-renewal-and-action-plan-complete-is-manual-audit',
    file: 'apps/api/src/apple-renewal-tasks/apple-renewal-tasks.service.ts',
    includes: [
      'apple_renewal_task.manual_complete',
      'completedViaUpdate',
      "completionSource: 'manual_operator_confirmation'",
      "completionPath: 'status_update'",
      'assertManualCompletionConfirmed(dto.confirmManualCompletion',
      'Manual renewal task completion requires confirmManualCompletion=true',
      'confirmManualCompletion: true',
      'externalRequestSent: false',
      'Manually confirmed renewal task'
    ],
    excludes: ["action: 'apple_renewal_task.complete'", 'Completed renewal task']
  },
  {
    name: 'apple-action-plan-complete-is-manual-audit',
    file: 'apps/api/src/apple-action-plans/apple-action-plans.service.ts',
    includes: [
      'apple_action_plan.manual_complete',
      "completionSource: 'manual_operator_confirmation'",
      'assertManualCompletionConfirmed(dto.confirmManualCompletion',
      'Manual Apple action plan completion requires confirmManualCompletion=true',
      'confirmManualCompletion: true',
      'externalRequestSent: false',
      'Manually confirmed Apple action plan'
    ],
    excludes: ["action: 'apple_action_plan.complete'", 'Completed Apple action plan']
  },
  {
    name: 'apple-renewal-admin-complete-is-manual-confirmation',
    file: 'apps/admin/src/views/apple/AppleRenewalTasksView.vue',
    includes: [
      '人工确认完成',
      '人工确认续费任务完成',
      '确认已人工处理',
      'confirmManualCompletion: true',
      '不会自动登录 Apple 官网',
      '不会自动取消订阅',
      '不会自动验证扣费结果',
      '续费任务已保存；只是更新工作台记录，未自动执行 Apple 官网动作',
      '续费任务已人工确认完成；未自动登录 Apple 官网执行或验证扣费',
      '续费工作台记录已延期1天；未自动登录 Apple 官网续费或验证扣费',
      '取消后该任务不会再作为待办展示；这不会自动登录 Apple 官网取消订阅',
      '续费工作台记录已取消；未自动登录 Apple 官网取消订阅'
    ],
    excludes: [
      '标记完成',
      '任务已完成',
      "ElMessage.success('续费任务已保存')",
      "ElMessage.success('续费任务已人工确认完成')",
      "ElMessage.success('任务已延期1天')",
      "ElMessage.success('任务已取消')"
    ]
  },
  {
    name: 'apple-renewal-generate-due-tasks-creates-workbench-only',
    file: 'apps/admin/src/views/apple/AppleRenewalTasksView.vue',
    includes: [
      '续费工作台任务已生成：扫描 ${result.scannedActivations} 条开通记录',
      '只创建或更新本系统待办，未自动登录 Apple 官网续费、取消订阅或验证扣费'
    ],
    excludes: ['ElMessage.success(\n      `扫描 ${result.scannedActivations} 条开通记录']
  },
  {
    name: 'apple-action-plan-submit-creates-workbench-task-only',
    file: 'apps/admin/src/views/apple/AppleActionPlansView.vue',
    includes: [
      '续费工作台任务已创建；等待人工处理或 Apple 扣费核实，未自动登录 Apple 官网续费',
      '停止续费工作台任务已创建；等待人工处理，未自动登录 Apple 官网取消订阅',
      '提交续费工作台'
    ],
    excludes: ['续费任务已提交', '停止续费任务已提交']
  },
  {
    name: 'apple-renewal-auto-renewal-copy-says-apple-charge',
    file: 'apps/admin/src/views/apple/AppleRenewalTasksView.vue',
    includes: [
      '等待 Apple 扣费',
      '等待 Apple 扣费任务',
      'Apple 扣费核实任务',
      '等待 Apple 自动扣费后再人工或 Worker 核实结果',
      "{ label: '等待 Apple 扣费', value: 'waiting_auto_renewal' }",
      "{ label: '等待 Apple 扣费', value: 'wait_auto_renewal' }",
      "{ label: '续费已核实', value: 'renewed_success' }"
    ],
    excludes: [
      '等待自动续费',
      "{ label: '已续费成功', value: 'renewed_success' }",
      '自动续费后再回填结果',
      "badge: '自动续费'",
      '自动续费任务集中'
    ]
  },
  {
    name: 'apple-account-detail-renewal-and-check-copy-does-not-fake-automation',
    file: 'apps/admin/src/views/apple/AppleAccountDetailView.vue',
    includes: [
      '人工官网证据或真实 Worker 检测完成后会显示结果状态',
      "waiting_auto_renewal: { label: '等 Apple 扣费'",
      "completed: { label: '人工确认完成'",
      "renewed_success: '续费已核实'",
      "automation: '官网 Worker 检测'"
    ],
    excludes: [
      '人工或自动检测完成后会显示结果状态',
      '等自动续费',
      "renewed_success: '续费成功'",
      "automation: '自动检测'"
    ]
  },
  {
    name: 'customer-detail-renewal-copy-says-apple-charge',
    file: 'apps/admin/src/views/common/CustomerDetailView.vue',
    includes: [
      "waiting_auto_renewal: { label: '等 Apple 扣费'",
      "const taskStatusOptions: Record<RenewalTask['status'], { label: string; tone: ChipTone }> = {\n  pending: { label: '待处理', tone: 'orange' },\n  processing: { label: '处理中', tone: 'blue' },\n  waiting_customer: { label: '等客户', tone: 'orange' },\n  waiting_payment: { label: '等收款', tone: 'orange' },\n  waiting_auto_renewal: { label: '等 Apple 扣费', tone: 'blue' },\n  waiting_manual_verify: { label: '等人工验证', tone: 'orange' },\n  completed: { label: '人工确认完成'"
    ],
    excludes: ['等自动续费']
  },
  {
    name: 'apple-renewal-backend-task-copy-says-apple-charge',
    file: 'apps/api/src/apple-renewal-tasks/apple-renewal-tasks.service.ts',
    includes: [
      '需先充值后再等待 Apple 扣费',
      '等待 Apple 扣费：',
      'Apple 扣费后检查服务是否成功续期',
      '确认 Apple 扣费风险：',
      '客户未确认前 Apple 自动扣费仍可能发生'
    ],
    excludes: [
      '需先充值后再等待自动续费',
      '等待自动续费：',
      '自动扣费后检查服务是否成功续期',
      '确认自动续费风险：',
      '客户未确认前自动续费仍开启'
    ]
  },
  {
    name: 'apple-renewal-and-action-plan-manual-complete-documented',
    file: 'docs/API.md',
    includes: [
      'apple_renewal_task.manual_complete',
      'apple_action_plan.manual_complete',
      'completionSource=manual_operator_confirmation',
      'confirmManualCompletion=true',
      'completionPath=status_update',
      '不会自动登录 Apple 官网',
      '不会自动取消订阅',
      '不会自动验证扣费结果'
    ]
  },
  {
    name: 'apple-balance-runtime-diagnostics-route-exists',
    file: 'apps/api/src/ops/ops.controller.ts',
    includes: ["@Get('apple-balance-runtime')", 'appleBalanceRuntimeDiagnostics']
  },
  {
    name: 'apple-balance-runtime-diagnostics-does-not-fake-readiness',
    file: 'apps/api/src/ops/ops.service.ts',
    includes: [
      'appleBalanceRuntimeDiagnostics',
      'APPLE_BALANCE_WORKER_COMMAND',
      'APPLE_BALANCE_WORKER_ARGS',
      'contract_check_required',
      'production_verification',
      'getAppleBalanceProductionVerificationStatus',
      'apple_balance_worker',
      'isNonNegativeDecimalString',
      'applePageEvidence',
      'isAppleOfficialEvidenceUrl',
      'checkedAt',
      '系统余额快照'
    ]
  },
  {
    name: 'apple-balance-runtime-diagnostics-visible-in-admin',
    file: 'apps/admin/src/views/system/CapabilityMatrixView.vue',
    includes: [
      'Apple 余额 Worker',
      'opsApi.appleBalanceRuntime()',
      'balance_worker_command',
      'balance_worker_args',
      'contract_check_required',
      'production_verification'
    ]
  },
  {
    name: 'apple-balance-runtime-diagnostics-documented',
    file: 'docs/API.md',
    includes: [
      'GET /api/ops/apple-balance-runtime',
      'APPLE_BALANCE_WORKER_COMMAND',
      'apple_balance_worker',
      '不会触发 Apple 登录',
      '不会解密 Apple ID 密码',
      'npm run apple-balance:task-smoke -- --input /secure/apple-balance-task-smoke.json',
      'scripts/fixtures/apple-balance-task-smoke.example.json'
    ]
  },
  {
    name: 'apple-web-runtime-strict-check-script',
    file: 'scripts/apple-web-worker-runtime-check.mjs',
    includes: [
      '--strict',
      '--apple-login-page',
      'launchPersistentContext',
      'APPLE_WEB_CHECK_SESSION_DIR',
      'worker_config_fingerprint',
      'workerConfigFingerprint',
      'Apple 登录页可打开；未输入账号或密码',
      'APPLE_WEB_CHECK_SIGN_IN_URL 必须指向 Apple 官方 HTTPS 页面',
      'Apple 登录入口被重定向到非 Apple 官方 HTTPS 页面',
      'isAppleOfficialHttpsUrl',
      'proxyServerMasked',
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED',
      'dedicatedWorkerEnabled',
      'APPLE_WEB_CHECK_PROCESS_ROLE',
      'processRole',
      'dedicated_worker',
      'currentProcessConsumesTasks',
      'workerConsumerConfigured',
      'workerConsumerConflict',
      'APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker requires APPLE_WEB_CHECK_WORKER_ENABLED=true',
      '请在 apple-web-worker 容器内运行本预检'
    ]
  },
  {
    name: 'apple-web-worker-compose-persists-runtime-session',
    file: 'docker-compose.apple-worker.yml',
    includes: ['apple-web-worker:', 'api_runtime:/app/.runtime', 'api_uploads:/app/uploads']
  },
  {
    name: 'apple-web-worker-compose-disables-api-consumer',
    file: 'docker-compose.apple-worker.yml',
    includes: [
      'api:',
      "APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED: 'true'",
      'APPLE_WEB_CHECK_PROCESS_ROLE: api',
      "APPLE_WEB_CHECK_WORKER_ENABLED: 'false'",
      "APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP: 'false'",
      'apple-web-worker:',
      "APPLE_OFFICIAL_PRICE_POLL_ENABLED: 'false'",
      "APPLE_OFFICIAL_PRICE_POLL_RUN_ON_STARTUP: 'false'",
      'APPLE_WEB_CHECK_PROCESS_ROLE: dedicated_worker',
      "APPLE_WEB_CHECK_WORKER_ENABLED: 'true'",
      'socks5://sing-box:2080',
      'http://sing-box:9090'
    ]
  },
  {
    name: 'apple-web-sing-box-config-production-env-and-secure-file',
    file: 'scripts/generate-apple-web-sing-box-config.mjs',
    includes: [
      'Env precedence: inherited process env > .env.production > .env',
      'loadReleaseEnv',
      'overrideLoaded',
      'preservedInheritedCount',
      'rawEncrypted',
      'FIELD_ENCRYPTION_KEY',
      "node.status !== 'available'",
      'preferredCountry',
      'preferredOutboundTag ?? outbounds[0].tag',
      'outbound.tls.utls',
      "fingerprint: normalizeUtlsFingerprint(url.searchParams.get('fp'))",
      "url.searchParams.get('type') === 'grpc'",
      "type: 'grpc'",
      "url.searchParams.get('serviceName')",
      'writeFile(outputPath',
      'mode: 0o600',
      'chmod(outputPath, 0o600)',
      'mode=0600'
    ]
  },
  {
    name: 'apple-balance-worker-bridge-exists',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      'APPLE_BALANCE_WORKER_DEFAULT_COMMAND',
      'APPLE_BALANCE_WORKER_DEFAULT_ARGS',
      'APPLE_BALANCE_WORKER_DISABLED',
      'APPLE_BALANCE_WORKER_COMMAND',
      'buildAppleBalanceWorkerResult',
      'runAppleBalanceWorkerCommand',
      'readAppleBalanceWorkerCommandResult',
      'apple_balance_worker',
      'workerConfigFingerprint',
      'resultPayload.balance must be a non-negative decimal',
      'getAppleBalancePageEvidence',
      'rejectCredentialPage',
      'isAppleCredentialPageUrl',
      'apple_balance_worker_evidence_missing',
      'system_snapshot',
      'apple_balance_worker_required',
      'shouldBlockByMissingBalanceWorker',
      'blocked_by_missing_worker',
      'Apple 余额 Worker 未配置；已保留系统余额快照并转人工确认',
      'check_balance success requires applePageEvidence from an Apple official page'
    ]
  },
  {
    name: 'apple-balance-worker-visible-boundary',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      'ID 余额核对',
      '配置 Apple 余额 Worker',
      '后读取官网页面结果',
      '不会标记实时余额成功',
      '创建余额核对任务',
      '回写成功结果（需官网证据）',
      '回写成功（需官网证据）',
      'getWriteSuccessPromptMessage',
      '缺少 Apple 官方页面 URL、时间和摘要会被后端拒绝',
      '批量官网余额核对任务已创建，等待 Apple 余额 Worker 回写官网页面证据；完成前不代表余额查询成功',
      '余额核对任务已转人工；系统余额快照仅作参考',
      '余额 Worker',
      '官网余额 Worker'
    ],
    excludes: [
      '生成系统余额快照',
      'ID 系统余额快照',
      '批量官网余额核对任务已创建，结果表会自动刷新'
    ]
  },
  {
    name: 'apple-balance-reconciliation-ledger-only-boundary',
    file: 'apps/admin/src/views/apple/AppleBalanceReconciliationView.vue',
    includes: [
      '这里只修系统余额和成本，不会自动查询官网',
      '不会自动登录 Apple 官网',
      '官网余额必须来自人工登录 Apple 官网或 Apple 余额 Worker 成功证据',
      '系统余额快照不能当作官网实时余额',
      '不是 Apple 官网实时余额',
      '不会查询 Apple 官网',
      '按人工官网核对或余额 Worker 证据改准系统记录',
      '建议先拿到 Apple 官方页面余额证据',
      '系统余额修正已保存；未自动登录 Apple 官网查询或验证余额'
    ],
    excludes: [
      '处理人工或自动查询发现的余额差异',
      '按实际查到的余额改准系统记录',
      '按实际余额更新系统余额和人民币成本。'
    ]
  },
  {
    name: 'apple-account-manual-topup-is-ledger-only',
    file: 'apps/admin/src/views/apple/AppleAccountsView.vue',
    includes: [
      '手工充值入账',
      '保存后只写 Apple ID 余额流水和成本，不会自动登录 Apple 官网兑换',
      '保存入账记录',
      '手工入账凭证',
      '未自动登录 Apple 官网兑换'
    ],
    excludes: ["ElMessage.success('充值已保存')", '保存充值']
  },
  {
    name: 'apple-account-manual-consumption-is-ledger-only',
    file: 'apps/admin/src/views/apple/AppleAccountsView.vue',
    includes: [
      '手工余额扣减',
      '保存后只写系统余额扣减流水和成本，不会自动登录 Apple 官网消费',
      '保存扣减记录',
      '手工余额扣减已保存；未自动登录 Apple 官网消费',
      '扣减记录'
    ],
    excludes: ["ElMessage.success('消费已保存')", '保存消费']
  },
  {
    name: 'apple-balance-reconciliation-adjustment-is-system-ledger-only',
    file: 'apps/admin/src/views/apple/AppleBalanceReconciliationView.vue',
    includes: [
      '修正系统余额',
      '只更新系统余额和成本快照；不会自动登录 Apple 官网查询或验证余额',
      '本入口不会自动登录 Apple',
      '也不会生成官网实时余额证据',
      '人工登录 Apple 官网或余额 Worker 证据确认后的实际余额',
      '本字段不会触发官网查询',
      '系统余额修正已保存；未自动登录 Apple 官网查询或验证余额'
    ],
    excludes: [
      "ElMessage.success('余额修正已保存')",
      '修正余额 ·',
      '保存修正',
      '请只在人工或自动查询确认后使用'
    ]
  },
  {
    name: 'apple-action-plan-manual-topup-is-ledger-only',
    file: 'apps/admin/src/views/apple/AppleActionPlansView.vue',
    includes: [
      'Apple ID 手工充值入账',
      '手工入账只更新 Apple ID 系统余额和成本，不会自动登录 Apple 官网兑换',
      '这里只保存账务余额和成本，不会自动登录 Apple 官网兑换',
      '保存入账记录',
      '未自动登录 Apple 官网兑换'
    ],
    excludes: ["ElMessage.success('充值已保存')", '保存充值']
  },
  {
    name: 'apple-balance-worker-capability-matrix-boundary',
    file: 'docs/FEATURE_CAPABILITY_MATRIX.md',
    includes: [
      'ID 余额核对',
      'APPLE_BALANCE_WORKER_COMMAND',
      'apple_balance_worker',
      'workerConfigFingerprint',
      'system_snapshot',
      '转人工',
      '人工回写',
      'applePageEvidence',
      'Apple 余额任务级 smoke',
      'npm run apple-balance:task-smoke -- --input /secure/apple-balance-task-smoke.json'
    ]
  },
  {
    name: 'apple-action-worker-capability-matrix-boundary',
    file: 'docs/FEATURE_CAPABILITY_MATRIX.md',
    includes: [
      '充值 / 取消订阅 / 修改手机号 / 修改密保 / 检查续费处理任务',
      'apple_action_worker',
      'workerConfigFingerprint',
      '5/5',
      'Apple 动作任务级 smoke',
      'npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json',
      'allowDestructiveActions=true'
    ]
  },
  {
    name: 'apple-balance-worker-documented',
    file: 'docs/APPLE_ID_WEB_CHECK_WORKER.md',
    includes: [
      'APPLE_BALANCE_WORKER_COMMAND',
      '默认已经使用上面的内置余额 Worker 起点',
      'scripts/apple-account-balance-worker.mjs',
      'APPLE_BALANCE_WORKER_BALANCE_URL',
      'APPLE_BALANCE_WORKER_BALANCE_SELECTOR',
      '默认配置只表示执行器命令存在',
      '验证码、设备确认、CAPTCHA、页面结构变化或未解析到余额时返回 `manual_required`',
      'npm run apple-workers:built-in-contract-check',
      '它使用合成任务，不登录 Apple、不写数据库、不请求平台 API',
      '不能代替真实测试账号联调和生产证据门禁',
      'scripts/fixtures/apple-worker-smoke.example.json',
      'npm run apple-workers:real-smoke -- --input',
      '不会写数据库、不会请求平台 API、不会发送通知',
      '默认只有所选检查返回 `success` 才通过',
      'npm run apple-balance:contract-check -- --strict',
      'resultPayload.balance',
      'resultPayload.applePageEvidence',
      '人工回写',
      'apple_balance_worker',
      'workerConfigFingerprint',
      '不会直接修改 Apple ID 系统余额'
    ]
  },
  {
    name: 'apple-account-balance-worker-script-is-real-and-conservative',
    file: 'scripts/apple-account-balance-worker.mjs',
    includes: [
      'https://account.apple.com/sign-in',
      'https://account.apple.com/account/manage',
      'APPLE_BALANCE_WORKER_CONTRACT_CHECK',
      'contractCheckResult',
      '合成任务不登录 Apple',
      'manual_required',
      'Apple 要求验证码、设备确认或 CAPTCHA',
      'Apple 余额页面未稳定返回余额，需要人工确认或更新余额选择器',
      'isAppleOfficialUrl',
      'isAppleSignInUrl',
      'isCredentialEntryPage',
      'APPLE_BALANCE_WORKER_SIGN_IN_URL 必须指向 Apple 官方 HTTPS 页面',
      "nonOfficialUrlResult('APPLE_BALANCE_WORKER_BALANCE_URL')",
      'apple_balance_worker_non_official_url',
      'apple_balance_worker_still_on_sign_in_page',
      'Apple 余额页面仍停留在登录页，需重新登录或人工确认',
      'resultPayload',
      'balance: parsed.balance',
      'applePageEvidence',
      'buildSuccessApplePageEvidence',
      'apple_balance_worker_missing_official_success_evidence',
      'Apple 账号余额读取无法生成 Apple 官方页面成功证据',
      'checkedAt',
      'normalizeAppleUrl(page.url())',
      'redact(text, sensitiveValues)'
    ],
    excludes: ['status: "success"', "status: 'success'"]
  },
  {
    name: 'apple-balance-manual-success-requires-official-page-evidence',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      "taskType === 'check_balance' && status === 'success'",
      'check_balance success requires resultPayload.balance as a non-negative decimal',
      'check_balance success requires applePageEvidence from an Apple official page',
      'manual_apple_official_site',
      'balanceSnapshot',
      'realTimeBalance'
    ]
  },
  {
    name: 'apple-balance-manual-success-template-requires-page-evidence',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      "task.taskType === 'check_balance'",
      '回写成功结果（需官网证据）',
      '回写成功（需官网证据）',
      'getWriteSuccessPromptMessage',
      '缺少 Apple 官方页面 URL、时间和摘要会被后端拒绝',
      'manual_apple_official_site',
      'applePageEvidence',
      'pageSummary'
    ]
  },
  {
    name: 'apple-balance-worker-contract-check-script',
    file: 'scripts/apple-balance-worker-contract-check.mjs',
    includes: [
      'APPLE_BALANCE_WORKER_COMMAND',
      'APPLE_BALANCE_WORKER_STRICT',
      'envPrecedence',
      'inherited process env > .env.production > .env',
      'loadReleaseEnv',
      'envFiles',
      'balance-contract-check@example.invalid',
      'workerConfigFingerprint',
      'stdout JSON 协议有效',
      'resultPayload.balance',
      'non-negative decimal',
      'balance worker success requires resultPayload.applePageEvidence',
      'applePageEvidence.pageUrl must be an Apple official page URL',
      'isAppleCredentialPageUrl'
    ]
  },
  {
    name: 'apple-balance-worker-contract-check-package-script',
    file: 'package.json',
    includes: ['apple-balance:contract-check', 'scripts/apple-balance-worker-contract-check.mjs']
  },
  {
    name: 'apple-gift-card-balance-success-requires-official-page-evidence',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      '礼品卡余额查询执行器返回成功但缺少有效余额',
      '礼品卡余额查询执行器返回成功但缺少 Apple 官方页面证据',
      'getAppleBalancePageEvidence',
      'resultRow.applePageEvidence',
      'applePageEvidence: null'
    ]
  },
  {
    name: 'apple-gift-card-balance-run-does-not-complete-failed-rows',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      'resolveGiftCardBalanceCheckRunStatus',
      'normalizeStoredGiftCardBalanceCheckRunStatus',
      "rows.every((row) => row.status === 'success')",
      "row.status === 'failed'",
      "return 'failed'"
    ]
  },
  {
    name: 'apple-gift-card-balance-admin-shows-run-failure',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      '上传并创建查询批次',
      '官网证据',
      "success: '官网证据成功'",
      'getGiftCardEvidenceSummary',
      'hasGiftCardApplePageEvidence',
      'isGiftCardRunFullyVerified',
      '礼品卡余额查询全部成功，已记录 Apple 官网证据',
      "run.status === 'failed'",
      '礼品卡余额查询失败，请查看失败行',
      '当前礼品卡批次查询失败，请查看失败行'
    ],
    excludes: [
      '上传并开始查询',
      "success: '成功'",
      '图片已上传，礼品卡余额查询已完成',
      '当前礼品卡批次已执行完成',
      "ElMessage.success('礼品卡余额查询已完成')"
    ]
  },
  {
    name: 'apple-gift-card-balance-script-returns-page-evidence',
    file: 'scripts/apple-gift-card-balance-query.mjs',
    includes: [
      'buildApplePageEvidence',
      'isAppleOfficialUrl',
      'APPLE_GIFT_CARD_BALANCE_QUERY_URL 必须指向 Apple 官方 HTTPS 页面',
      'apple_gift_card_balance_non_official_url',
      'pageUrl: page.url()',
      'pageTitle',
      'checkedAt',
      'applePageEvidence: await buildApplePageEvidence(page)'
    ]
  },
  {
    name: 'apple-gift-card-balance-page-evidence-documented',
    file: 'docs/APPLE_ID_WEB_CHECK_WORKER.md',
    includes: [
      'APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND',
      'applePageEvidence',
      'Apple 官方页面 URL',
      '缺余额或缺官网页面证据'
    ]
  },
  {
    name: 'apple-web-worker-writes-redacted-page-evidence',
    file: 'apps/api/src/apple-automation-tasks/apple-web-check.worker.ts',
    includes: [
      'applePageEvidence',
      'buildApplePageEvidence',
      'redactApplePageText',
      'redactAppleUrl',
      'isAppleOfficialHttpsUrl',
      'APPLE_WEB_CHECK_SIGN_IN_URL 必须指向 Apple 官方 HTTPS 页面',
      '[apple-id]',
      '[code]'
    ]
  },
  {
    name: 'apple-web-worker-uses-persistent-session-and-clears-manual-input',
    file: 'apps/api/src/apple-automation-tasks/apple-web-check.worker.ts',
    includes: [
      'launchPersistentContext',
      'prepareSessionDir',
      'APPLE_WEB_CHECK_SESSION_DIR',
      'clearManualInputAfterAttempt',
      'clearManualInput'
    ]
  },
  {
    name: 'apple-web-worker-fails-runtime-errors-without-stuck-running',
    file: 'apps/api/src/apple-automation-tasks/apple-web-check.worker.ts',
    includes: [
      'writeWorkerRuntimeFailure',
      'apple_web_worker_runtime_error',
      "source: 'apple_web_worker'",
      "workerStatus: 'failed'",
      'workerConfigFingerprint',
      "errorStage: 'worker_runtime'",
      'sanitizeWorkerErrorMessage'
    ]
  },
  {
    name: 'apple-web-manual-input-is-one-time-with-ttl',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      'APPLE_WEB_MANUAL_INPUT_DEFAULT_TTL_MS',
      'APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS',
      'expiresAt',
      'valueCleared',
      '已提交人工输入，任务重新入队等待 Worker 续跑；完成前不代表官网动作成功',
      '人工输入已消费并清除明文值'
    ],
    excludes: ['已提交人工输入，任务重新进入队列']
  },
  {
    name: 'apple-web-manual-input-admin-does-not-fake-executed',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      '已提交人工输入，任务重新入队等待 Worker 续跑；完成前不代表官网动作成功',
      '输入验证码/人工信息',
      '请输入验证码、设备确认结果或处理说明'
    ],
    excludes: ['已提交人工输入，任务会重新执行']
  },
  {
    name: 'apple-web-manual-input-relay-documented',
    file: 'docs/APPLE_ID_WEB_CHECK_WORKER.md',
    includes: [
      '重新入队等待 Worker 续跑；完成前不代表官网动作成功',
      '验证码接力只用于延续同一 Apple 官网会话',
      '不绕过 Apple 安全验证',
      '人工输入默认 5 分钟过期',
      'Worker 消费后必须清除明文值'
    ],
    excludes: ['第一版还没有实现“保持同一浏览器会话等待后台输入验证码后继续”的接力流程']
  },
  {
    name: 'apple-web-page-evidence-documented',
    file: 'docs/APPLE_ID_WEB_CHECK_WORKER.md',
    includes: [
      'resultPayload.applePageEvidence',
      '脱敏后的页面 URL、标题和页面提示摘要',
      '不保存原始 Apple ID',
      'URL query/hash',
      '人工回写 `check_status` 结果时也必须提供'
    ]
  },
  {
    name: 'apple-status-manual-success-template-requires-page-evidence',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      'manual_apple_official_site',
      'pageSummary',
      'checkedAt: new Date().toISOString()',
      '回写成功结果（需官网证据）',
      '回写成功（需官网证据）',
      'getWriteSuccessPromptMessage',
      '缺少 Apple 官方页面 URL、时间和摘要会被后端拒绝'
    ]
  },
  {
    name: 'apple-web-session-resume-documented',
    file: 'docs/APPLE_ID_WEB_CHECK_WORKER.md',
    includes: [
      'APPLE_WEB_CHECK_SESSION_DIR',
      'APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS',
      '持久化浏览器资料目录',
      'Worker 消费一次后必须清掉明文值'
    ]
  },
  {
    name: 'apple-action-worker-bridge-exists',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      'APPLE_ACTION_WORKER_DEFAULT_COMMAND',
      'APPLE_ACTION_WORKER_DEFAULT_ARGS',
      'APPLE_ACTION_WORKER_DISABLED',
      'APPLE_ACTION_WORKER_COMMAND',
      'runAppleActionWorkerCommand',
      'readAppleActionWorkerCommandResult',
      'sanitizeAppleActionWorkerPayload',
      'redactAppleActionWorkerUrls',
      'normalizeWritableResultPayload',
      'getAppleActionPageEvidence',
      'normalizeAppleOfficialEvidenceUrl',
      'rejectCredentialPage',
      'isAppleCredentialPageUrl',
      "url.protocol !== 'https:'",
      'apple_action_worker_evidence_missing',
      'shouldBlockByMissingActionWorker',
      'apple_action_worker_required',
      'Apple 动作 Worker 未配置；高风险动作已转人工确认',
      "taskType === 'topup'",
      "taskType === 'cancel_subscription'",
      "taskType === 'change_phone'",
      "taskType === 'change_security'",
      "taskType === 'check_renewal'"
    ]
  },
  {
    name: 'apple-action-worker-workbench-visible-boundary',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      '配置 Apple 动作 Worker',
      '后会真实调用官网动作',
      '未配置、执行失败或缺官网证据时转人工',
      '后会真实调用官网取消流程',
      '后才会真实调用官网资料维护流程',
      '配置 Apple 动作 Worker 后会真实执行',
      '尝试执行',
      '尝试执行任务',
      '创建取消任务，等 Worker 证据或转人工',
      '创建资料维护任务，缺官网证据不写成功'
    ],
    excludes: [
      '真实充值 Worker 接入前不会自动操作 Apple',
      '真实取消订阅 Worker 接入前不会自动操作 Apple',
      '真实维护 Worker',
      '当前只创建人工处理任务',
      '>执行任务</AppButton>'
    ]
  },
  {
    name: 'apple-action-worker-default-message-requires-evidence',
    file: 'apps/api/src/apple-automation-tasks/apple-automation-tasks.service.ts',
    includes: [
      'Apple 动作 Worker 返回成功并已通过官网证据校验',
      'apple_action_worker_evidence_missing',
      'Apple 动作 Worker 返回成功但缺少 Apple 官方页面动作证据'
    ],
    excludes: ['Apple 自动化动作执行器已完成']
  },
  {
    name: 'apple-action-worker-contract-check-script',
    file: 'scripts/apple-action-worker-contract-check.mjs',
    includes: [
      'APPLE_ACTION_WORKER_COMMAND',
      'APPLE_ACTION_WORKER_STRICT',
      'envPrecedence',
      'inherited process env > .env.production > .env',
      'loadReleaseEnv',
      'envFiles',
      'contractCheck',
      'contract-check@example.invalid',
      'supportedActionTypes',
      'workerConfigFingerprint',
      'task_type_coverage',
      'contractTaskResults',
      'applePageEvidence.actionType must match requested taskType',
      'contractCheck 合成任务不能返回 failed',
      'stdout JSON 协议有效',
      'manual_required',
      'worker success requires resultPayload.applePageEvidence',
      "url.protocol === 'https:'",
      'applePageEvidence.pageUrl must be an Apple official page URL',
      'isAppleCredentialPageUrl'
    ]
  },
  {
    name: 'apple-action-manual-success-template-requires-page-evidence',
    file: 'apps/admin/src/views/apple/AppleAutomationTasksView.vue',
    includes: [
      '回写成功结果（需官网证据）',
      '回写成功（需官网证据）',
      'getWriteSuccessPromptMessage',
      '缺少 Apple 官方页面 URL、时间和摘要会被后端拒绝',
      'getWriteSuccessResultTemplate',
      'applePageEvidence',
      "pageUrl: ''",
      "completedAt: ''",
      "evidenceSummary: ''"
    ]
  },
  {
    name: 'apple-action-worker-contract-check-package-script',
    file: 'package.json',
    includes: ['apple-action:contract-check', 'scripts/apple-action-worker-contract-check.mjs']
  },
  {
    name: 'apple-action-worker-visible-boundary',
    file: 'apps/admin/src/views/system/CapabilityMatrixView.vue',
    includes: [
      'APPLE_ACTION_WORKER_COMMAND',
      'appleActionRuntime',
      'apple-action:contract-check',
      'apple_action_worker',
      '当前执行器配置',
      '默认使用内置 Apple 动作 Worker 起点',
      '入口存在不代表 Apple 页面动作已验收'
    ]
  },
  {
    name: 'apple-action-worker-config-documented',
    file: 'docs/APPLE_ID_WEB_CHECK_WORKER.md',
    includes: [
      'Apple ID 高风险动作执行器',
      'APPLE_ACTION_WORKER_COMMAND',
      'scripts/apple-action-worker.mjs',
      'APPLE_ACTION_WORKER_CHECK_RENEWAL_URL',
      'APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR',
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES',
      'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
      'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON',
      '破坏性动作',
      'Apple 官方动作配方',
      'confirmTopupAutomation',
      'confirmOpenSubscriptionAutomation',
      '只有命中 `APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR`',
      '旧自动化模块生产要做到原有 5/5 动作证据',
      'npm run apple-action:contract-check -- --strict',
      'resultPayload.applePageEvidence',
      'resultPayload.workerConfigFingerprint',
      '后台生产证据只认同一指纹下的成功任务',
      'Apple 官方页面 URL',
      '"status": "success"',
      '只有返回 `success` 且 `resultPayload.applePageEvidence` 有效时才会写任务成功',
      '不代表已经完成所有 Apple 页面动作适配'
    ]
  },
  {
    name: 'apple-action-worker-script-is-conservative',
    file: 'scripts/apple-action-worker.mjs',
    includes: [
      'https://account.apple.com/sign-in',
      'https://account.apple.com/account/manage',
      'APPLE_ACTION_WORKER_CONTRACT_CHECK',
      'contractCheckResult',
      '合成任务不登录 Apple',
      'DESTRUCTIVE_TASK_TYPES',
      'ACTION_RECIPE_ENV_KEYS',
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES',
      'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
      'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON',
      'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON',
      'confirmTopupAutomation',
      'confirmOpenSubscriptionAutomation',
      'apple_action_worker_recipe_confirmation_required',
      'apple_action_worker_destructive_recipes_disabled',
      'destructiveActionsRequireOperator: true',
      'APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR',
      'expectedRenewalText',
      'isAppleOfficialUrl',
      'isAppleSignInUrl',
      'isCredentialEntryPage',
      'APPLE_ACTION_WORKER_SIGN_IN_URL 必须指向 Apple 官方 HTTPS 页面',
      "nonOfficialUrlResult('APPLE_ACTION_WORKER_CHECK_RENEWAL_URL')",
      'apple_action_worker_non_official_url',
      'apple_action_worker_still_on_sign_in_page',
      'Apple 续费页面仍停留在登录页，需重新登录或人工确认',
      'Apple 续费页面已打开，但未命中明确验收选择器或期望文本，需人工确认',
      'Apple 续费状态检查已通过官网页面证据校验',
      'Apple 动作配方已执行并通过官网页面证据校验',
      'applePageEvidence',
      'buildSuccessApplePageEvidence',
      'apple_action_worker_missing_official_success_evidence',
      'Apple 续费状态检查无法生成 Apple 官方页面成功证据',
      'actionType: taskType',
      'normalizeAppleUrl(page.url())',
      'redact(text, sensitiveValues)'
    ]
  },
  {
    name: 'apple-action-worker-api-boundary-documented',
    file: 'docs/API.md',
    includes: [
      'APPLE_ACTION_WORKER_COMMAND',
      '只有执行器返回 `success` 且 `resultPayload.applePageEvidence`',
      'workerConfigFingerprint',
      '旧执行器配置时代的成功任务不会继续点亮当前生产动作证据',
      'npm run apple-action:contract-check -- --strict',
      'npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json',
      'scripts/fixtures/apple-action-task-smoke.example.json',
      'allowDestructiveActions=true',
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true',
      'APPLE_ACTION_WORKER_*_RECIPE_JSON',
      'confirmTopupAutomation',
      '缺少官网页面证据不会伪造成功',
      '未配置该命令时仍返回 `waiting_manual_verify`'
    ]
  },
  {
    name: 'v2-balance-ledger-is-database-immutable-outside-acceptance-cleanup',
    file: 'apps/api/prisma/migrations/20260726190000_id_business_v2_balance_ledger_immutable/migration.sql',
    includes: [
      'CREATE OR REPLACE FUNCTION "protect_id_business_v2_balance_ledger"()',
      "IF TG_OP = 'DELETE' AND right(current_database(), 11) = '_acceptance'",
      "RAISE EXCEPTION 'V2 balance ledger is immutable'",
      'BEFORE UPDATE OR DELETE ON "id_business_v2_balance_ledger"'
    ]
  },
  {
    name: 'v2-stage2802-acceptance-verifies-transactions-concurrency-ledger-and-cleanup',
    file: 'scripts/acceptance-v2-stage2802.mjs',
    includes: [
      "endsWith('/v2802_acceptance')",
      'new IdBusinessV2GiftCardCreditService',
      'v2802_injected_transaction_failure',
      'failedCreditAudits: 0',
      'concurrentAccountLockAllowsOneOrder: true',
      'concurrentConsumptionWritesOneLedger: true',
      'completedOrderCreatesActivationFromConsumption: true',
      'databaseRejectsLedgerMutation: true',
      'accountTotalsEqualImmutableLedgerNet: true',
      'noOrphanSuccessState: true',
      'await cleanup()'
    ]
  },
  {
    name: 'v2-stage2802-acceptance-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2802": "npm run build --workspace @apple-business/api && node scripts/acceptance-v2-stage2802.mjs"'
    ]
  },
  {
    name: 'v2-option-selectors-are-authenticated-readonly-without-dictionary-management',
    file: 'apps/api/src/id-business-v2/options/id-business-v2-options.controller.ts',
    includes: [
      "@Controller('id-business-v2/options')",
      "@RequirePermissions('data.dictionary.manage')",
      "@Get('selectors')",
      "@Get('business-tree')",
      '@RequirePermissions()',
      'return this.optionsService.listSelectors(type, parentId)',
      'return this.optionsService.getBusinessTree()'
    ]
  },
  {
    name: 'v2-sensitive-buttons-use-independent-field-permissions-and-reasons',
    file: 'apps/admin/src/v2/features/accounts/V2AccountsView.vue',
    includes: [
      'page.canRevealAppleId',
      '(item.hasPassword && page.canRevealPassword)',
      '(item.hasPhone && page.canRevealPhone)',
      '(item.hasSecurityInfo && page.canRevealSecurity)',
      ':can-view-sensitive="canOpenSensitiveAccess(row)"',
      '@view-sensitive="page.openSensitiveAccess(row)"',
      'const revealFieldOptions',
      'target.hasPassword && canRevealPassword.value',
      'target.hasPhone && canRevealPhone.value',
      'target.hasSecurityInfo && canRevealSecurity.value',
      "hasUserPermission(authStore.user, 'apple.account.view_full')",
      "hasUserPermission(authStore.user, 'apple.secret.view_password')",
      "hasUserPermission(authStore.user, 'apple.secret.view_phone')",
      "hasUserPermission(authStore.user, 'apple.secret.view_security')",
      ':disabled="!page.revealForm.field || !page.revealForm.reason.trim()"',
      'idBusinessV2AccountsApi.revealSecret'
    ]
  },
  {
    name: 'v2-stage2804-acceptance-verifies-role-secrets-audits-ui-and-cleanup',
    file: 'scripts/acceptance-v2-stage2804.mjs',
    includes: [
      "new URL(databaseUrl).pathname.toLowerCase(),\n    '/v2804_acceptance'",
      "['admin', 'operation', 'finance', 'technician']",
      "'V2804 最小权限'",
      'unauthenticatedRoutesReturn401: true',
      'rolePermissionMatrixPassed: true',
      'sensitiveFieldsEncryptedAndHashedAtRest: true',
      'perFieldPermissionAndReasonRequired: true',
      'approvedAccessLinkedToOperatorAndAudit: true',
      'accountingReversalAudited: true',
      'refundAudited: true',
      'softDeleteAudited: true',
      'workerRetryAuditedWithoutOfficialSuccess: true',
      'failureResolutionAuditedWithoutOfficialSuccess: true',
      'manualExchangeCollectionSuccessOrFailureAudited: true',
      'process.env.V2_STAGE2804_ACCEPTANCE_API_LOG_PATH',
      "assert.equal(applicationLogText.includes(secret), false, '应用日志泄露敏感明文')",
      'fullResponseAuditAndApplicationLogLeakScanPassed: true',
      'ALTER TABLE "${table}" DISABLE TRIGGER USER',
      'ALTER TABLE "${table}" ENABLE TRIGGER USER',
      'await cleanup()'
    ]
  },
  {
    name: 'v2-stage2804-acceptance-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2804": "npm run build --workspace @apple-business/api && node scripts/acceptance-v2-stage2804.mjs"'
    ]
  },
  {
    name: 'v2-production-preview-proxies-the-configured-real-api',
    file: 'apps/admin/vite.config.ts',
    includes: [
      'process.env.VITE_DEV_API_PROXY_TARGET',
      'env.VITE_DEV_API_PROXY_TARGET',
      'server:',
      'preview:',
      'target: apiProxyTarget',
      'changeOrigin: true'
    ]
  },
  {
    name: 'v2-stage2805-acceptance-verifies-production-ui-workflows-and-responsive-states',
    file: 'scripts/acceptance-v2-stage2805.mjs',
    includes: [
      "new URL(databaseUrl).pathname.toLowerCase(),\n    '/v2805_acceptance'",
      'assertLocalAcceptanceDatabase(apiBaseUrl, databaseUrl)',
      "previewHtml.includes('/@vite/client')",
      '/v2/workbench/renewals',
      '/v2/workbench/order-entry',
      '/v2/workbench/topups',
      '/v2/accounts',
      '/v2/orders',
      '/v2/customers',
      '/v2/records/topups',
      '/v2/records/activations',
      '/v2/exchange-rates',
      '/v2/options',
      'viewport: { width: 1440, height: 900 }',
      'viewport: { width: 390, height: 844 }',
      'createCustomerThroughUi(page)',
      'createAccountThroughUi(page, selectors)',
      'topupThroughUi(page, account, selectors)',
      'completeAndRefundThroughUi(page, completedOrder.orderNo)',
      'cancelOrderThroughUi(page, cancelledOrder.orderNo)',
      'createRenewalTaskThroughUi(page, renewalOrderNo)',
      'collectExchangeRateThroughUi(page)',
      'verifyFailureRecovery(desktopContext)',
      'verifyPermissionState(browser)',
      'renewalCancelTaskCreatedWithoutOfficialSuccess: true',
      'browserErrorCount: 0',
      'unexpectedHttpFailureCount: 0',
      'pageOverflowCount: 0'
    ],
    excludes: ['mockData', '模拟成功', 'appleOfficialExecuted: true']
  },
  {
    name: 'v2-stage2805-acceptance-command-is-registered',
    file: 'package.json',
    includes: ['"acceptance:v2-stage2805": "node scripts/acceptance-v2-stage2805.mjs"']
  },
  {
    name: 'v2-stage2806-legacy-api-is-read-only-without-blocking-v2-or-shared-routes',
    file: 'apps/api/src/common/interceptors/legacy-business-read-only.interceptor.ts',
    includes: [
      "const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])",
      "'/apple'",
      "'/codes'",
      "'/customers'",
      "'/source-platforms'",
      "'/message-templates'",
      "'/exchange-rates'",
      "code: 'LEGACY_BUSINESS_READ_ONLY'",
      'HttpStatus.LOCKED',
      "this.configService.get<string>('LEGACY_BUSINESS_READ_ONLY', 'true') === 'true'"
    ],
    excludes: ["'/id-business-v2'", "'/attachments'", "'/users'", "'/audit-logs'"]
  },
  {
    name: 'v2-stage2806-legacy-read-only-default-and-rollback-switch-are-validated',
    file: 'apps/api/src/config/env.validation.ts',
    includes: [
      'LEGACY_BUSINESS_READ_ONLY?: string',
      'LEGACY_BUSINESS_FROZEN_AT?: string',
      "assertBooleanString('LEGACY_BUSINESS_READ_ONLY'",
      'LEGACY_BUSINESS_FROZEN_AT must be a valid ISO date-time',
      "LEGACY_BUSINESS_READ_ONLY: config.LEGACY_BUSINESS_READ_ONLY ?? 'true'"
    ]
  },
  {
    name: 'v2-stage2806-admin-marks-legacy-pages-as-queryable-read-only-archives',
    file: 'apps/admin/src/layouts/AdminLayout.vue',
    includes: [
      'isLegacyArchiveMenuItem(item)',
      'title="历史只读归档"',
      'v-if="isLegacyArchiveRoute"',
      '旧业务数据仍可查询，新增、修改、删除和自动任务已冻结。',
      '@click="openV2Workspace"'
    ]
  },
  {
    name: 'v2-stage2806-archive-script-requires-full-backup-restore-and-table-fingerprints',
    file: 'scripts/v2806-legacy-archive.mjs',
    includes: [
      'const LEGACY_TABLES = [',
      'const SHARED_TABLES = [',
      "const V2_TABLE_PREFIX = 'id_business_v2_'",
      "'pg_dump'",
      "'--format=custom'",
      "'--schema=public'",
      "'pg_restore'",
      "'--exit-on-error'",
      'buildCatalogSql(expectedTables)',
      'sourceCatalogFingerprint',
      'restoredCatalogFingerprint',
      'tableMismatchCount',
      'invalidForeignKeyCount',
      'splitTargetDetected',
      "status: 'prepared_not_deployed'",
      'v2806Complete = report.archiveEvidencePassed && report.blockingReasons.length === 0'
    ],
    excludes: [
      'prisma.appleAccount.delete',
      'prisma.appleOrder.delete',
      'prisma.idBusinessV2Order.delete',
      'LEGACY_BUSINESS_READ_ONLY=true;'
    ]
  },
  {
    name: 'v2-stage2806-archive-command-is-registered',
    file: 'package.json',
    includes: ['"acceptance:v2-stage2806": "node scripts/v2806-legacy-archive.mjs"']
  },
  {
    name: 'v2-stage2806-production-authority-check-fails-closed-on-database-or-runtime-mismatch',
    file: 'scripts/v2806-production-authority-check.mjs',
    includes: [
      "mode: 'readonly_remote_production_authority_probe'",
      "key: 'archive_backup_sha256'",
      "key: 'database_target'",
      "key: 'catalog_fingerprint'",
      "key: 'legacy_catalog_fingerprint'",
      "key: 'shared_catalog_fingerprint'",
      "key: 'v2_catalog_fingerprint'",
      "key: 'classified_table_coverage'",
      "key: 'foreign_keys'",
      "key: 'triggers'",
      "key: 'pm2_runtime'",
      "key: 'remote_local_health'",
      'const authorityConfirmed = failedChecks.length === 0',
      'const observedDrift = checks',
      'v2806Complete: false',
      'verifiedSupabaseEndpointAliasAccepted: true',
      'sharedAndV2RuntimeDriftAccepted: true',
      'legacyCatalogMismatchRejected: true',
      'Do not deploy or switch databases'
    ],
    excludes: ['process.env.DATABASE_URL = deployEnv.get', 'v2806Complete: true']
  },
  {
    name: 'v2-stage2806-production-authority-command-is-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2806:authority": "node scripts/v2806-production-authority-check.mjs"'
    ]
  },
  {
    name: 'v2-stage2806-production-freeze-smoke-is-authenticated-safe-and-fails-closed',
    file: 'scripts/v2806-production-freeze-smoke.mjs',
    includes: [
      "const defaultInputPath = '/secure/v2806-production-freeze-smoke.json'",
      'V2806 production freeze smoke input permissions must be 0600',
      'assertNoPlaceholderSmokeInput(input,',
      'Authorization: `Bearer ${config.adminBearerToken}`',
      'assertStatus(result, 423, label)',
      "result.errorCode !== 'LEGACY_BUSINESS_READ_ONLY'",
      'new Date(result.frozenAt).toISOString() !== expectedFrozenAt',
      '`id-business-v2/customers/${nonexistentV2CustomerId}`',
      "assertStatus(v2SafeWriteProbe, 404, 'V2 nonexistent customer delete')",
      'noBusinessRowsCreatedOrDeleted: true',
      'v2806Complete: false'
    ],
    excludes: [
      'console.log(config.adminBearerToken)',
      "request(config, 'POST', 'id-business-v2/customers'",
      "request(config, 'DELETE', 'id-business-v2/customers/"
    ]
  },
  {
    name: 'v2-stage2806-production-freeze-smoke-command-and-safe-template-are-registered',
    file: 'package.json',
    includes: [
      '"acceptance:v2-stage2806:production": "node scripts/v2806-production-freeze-smoke.mjs"'
    ]
  },
  {
    name: 'sensitive-access-approval-is-verified-before-approved-log',
    file: 'apps/api/src/common/sensitive-access-approval.ts',
    includes: [
      'verifySensitiveAccessApproval',
      'approval.requesterId !== input.requesterId',
      "approval.status !== 'approved'",
      'approval.module !== input.module',
      'approval.fieldName !== input.fieldName',
      'approval.objectType !== input.objectType',
      'approval.objectId && approval.objectId !== (input.objectId ?? null)',
      'approval.expiresAt && approval.expiresAt.getTime() <= now.getTime()'
    ]
  },
  {
    name: 'sensitive-reveal-does-not-default-to-approved',
    file: 'apps/api/src/apple-accounts/apple-accounts.service.ts',
    includes: [
      'verifySensitiveAccessApproval(this.prisma',
      'approved,',
      'approvalId: dto.approvalId?.trim() || null'
    ],
    excludes: ['approved: true,']
  },
  {
    name: 'gift-card-topup-list-does-not-return-plaintext-code',
    file: 'apps/api/src/apple-balances/apple-balances.service.ts',
    includes: [
      'verifySensitiveAccessApproval(this.prisma',
      'giftCardCode: topup.giftCardCodeTail ? `****${topup.giftCardCodeTail}` : null',
      'approvalId: dto.approvalId?.trim() || null'
    ],
    excludes: ['giftCardCode: this.fieldEncryptionService.decrypt(topup.giftCardCodeEncrypted)']
  },
  {
    name: 'customer-phone-reveal-does-not-default-to-approved',
    file: 'apps/api/src/customers/customers.service.ts',
    includes: [
      'verifySensitiveAccessApproval(this.prisma',
      "fieldName: 'phone'",
      'approved,',
      'approvalId: dto.approvalId?.trim() || null'
    ],
    excludes: ['approved: true,']
  },
  {
    name: 'redeem-code-reveal-does-not-default-to-approved',
    file: 'apps/api/src/redeem-codes/redeem-codes.service.ts',
    includes: [
      'verifySensitiveAccessApproval(this.prisma',
      "fieldName: 'redeemCode'",
      'approved,',
      'approvalId: dto.approvalId?.trim() || null'
    ],
    excludes: ['approved: true,']
  },
  {
    name: 'sensitive-approval-visible-as-linked-ledger-in-admin',
    file: 'apps/admin/src/views/system/SecurityView.vue',
    includes: [
      '敏感审批台账',
      '审批单 ID',
      '查看敏感字段时仍需携带审批单 ID 并通过后端校验',
      '不会自动展示敏感字段，查看时仍需携带审批单 ID 校验'
    ],
    excludes: ["ElMessage.success('审批申请已提交')", "ElMessage.success('已批准')"]
  }
];

const failures = [];
const archivedV2AutomationChecks = checks.filter((check) =>
  isArchivedV2AutomationCheck(check.name)
);
const activeChecks = checks.filter((check) => !isArchivedV2AutomationCheck(check.name));
const modularBackendCompanions = new Map([
  [
    'apps/api/src/id-business-v2/accounts/id-business-v2-accounts.service.ts',
    [
      'apps/api/src/id-business-v2/accounts/id-business-v2-account-import.ts',
      'apps/api/src/id-business-v2/accounts/id-business-v2-account-support.ts'
    ]
  ],
  [
    'apps/api/src/id-business-v2/options/id-business-v2-options.service.ts',
    [
      'apps/api/src/id-business-v2/options/id-business-v2-option-input.ts',
      'apps/api/src/id-business-v2/options/id-business-v2-option-query.ts',
      'apps/api/src/id-business-v2/options/id-business-v2-option-support.ts'
    ]
  ],
  [
    'apps/api/src/id-business-v2/orders/id-business-v2-order-lock.service.ts',
    ['apps/api/src/id-business-v2/orders/id-business-v2-order-lock-support.ts']
  ],
  [
    'apps/api/src/id-business-v2/orders/id-business-v2-order-entry.service.ts',
    ['apps/api/src/id-business-v2/orders/id-business-v2-order-entry-support.ts']
  ],
  [
    'apps/api/src/id-business-v2/orders/id-business-v2-order-lifecycle.service.ts',
    ['apps/api/src/id-business-v2/orders/id-business-v2-order-lifecycle-support.ts']
  ],
  [
    'apps/api/src/id-business-v2/renewals/id-business-v2-manual-renewal.service.ts',
    ['apps/api/src/id-business-v2/renewals/id-business-v2-manual-renewal-support.ts']
  ],
  [
    'apps/api/src/id-business-v2/renewals/id-business-v2-renewal-settlement.service.ts',
    [
      'apps/api/src/id-business-v2/renewals/id-business-v2-renewal-settlement-operations.ts',
      'apps/api/src/id-business-v2/renewals/id-business-v2-renewal-settlement-support.ts',
      'apps/api/src/id-business-v2/renewals/id-business-v2-renewal-settlement-types.ts'
    ]
  ]
]);

function readProjectFile(file) {
  const filePath = path.join(rootDir, file);
  if (!fs.existsSync(filePath)) {
    failures.push({ name: 'file-exists', file, reason: 'missing file' });
    return '';
  }
  return fs.readFileSync(filePath, 'utf8');
}

function readCheckSource(check) {
  const sourceFiles = new Set([check.file, ...(modularBackendCompanions.get(check.file) ?? [])]);
  if (/^apps\/admin\/src\/v2\/features\/[^/]+\/V2[^/]+View\.vue$/.test(check.file)) {
    const featureDirectory = path.dirname(path.join(rootDir, check.file));
    for (const filePath of findSourceFiles(featureDirectory)) {
      sourceFiles.add(path.relative(rootDir, filePath));
    }
  }
  return [...sourceFiles].map(readProjectFile).join('\n');
}

function findSourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return findSourceFiles(filePath);
    return /\.(?:css|ts|vue)$/.test(entry.name) && !entry.name.endsWith('.spec.ts')
      ? [filePath]
      : [];
  });
}

for (const check of activeChecks) {
  const source = readCheckSource(check);

  for (const text of check.includes ?? []) {
    if (!source.includes(text)) {
      failures.push({
        name: check.name,
        file: check.file,
        reason: `missing required text: ${text}`
      });
    }
  }

  for (const text of check.excludes ?? []) {
    if (source.includes(text)) {
      failures.push({
        name: check.name,
        file: check.file,
        reason: `forbidden text found: ${text}`
      });
    }
  }

  for (const [text, minimum] of Object.entries(check.minOccurrences ?? {})) {
    const count = source.split(text).length - 1;
    if (count < minimum) {
      failures.push({
        name: check.name,
        file: check.file,
        reason: `expected at least ${minimum} occurrences of ${text}, got ${count}`
      });
    }
  }
}

runFullAutomationReadinessHistoryBehaviorCheck();

if (failures.length) {
  console.error('Capability boundary check failed:');
  for (const failure of failures) {
    console.error(`- ${failure.file}: ${failure.reason} (${failure.name})`);
  }
  process.exitCode = 1;
} else {
  console.log(
    JSON.stringify(
      {
        ok: true,
        checks: activeChecks.map((check) => check.name),
        archivedV2AutomationChecks: archivedV2AutomationChecks.map((check) => check.name)
      },
      null,
      2
    )
  );
}

function isArchivedV2AutomationCheck(name) {
  if (
    /^v2-stage(?:260[4-7]|270[1-6]|2801|2803|2804|2805)(?:-|$)/.test(name) ||
    /^v2-(?:binance|okx|otc)-/.test(name) ||
    name.startsWith('v2-exchange-rate-')
  ) {
    return true;
  }

  return /^v2-renewal-(?:open-schema|cancel-schema|cancel-creates|worker|runtime|settlement)/.test(
    name
  );
}

function runFullAutomationReadinessHistoryBehaviorCheck() {
  const file = 'apps/admin/src/utils/fullAutomationReadinessHistory.ts';
  try {
    const source = readProjectFile(file);
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true
      },
      fileName: file
    }).outputText;

    const now = Date.parse('2026-07-01T12:00:00.000Z');
    assertFullReadinessHistoryReturnsFreshResult({ file, compiled, now });
    assertFullReadinessHistoryClearsInvalidPayload({
      file,
      compiled,
      now,
      name: 'full-readiness-history-clears-corrupt-json',
      raw: '{not-json'
    });
    assertFullReadinessHistoryClearsInvalidPayload({
      file,
      compiled,
      now,
      name: 'full-readiness-history-clears-invalid-schema',
      raw: JSON.stringify({ ok: true, finishedAt: '2026-07-01T11:00:00.000Z' })
    });
    assertFullReadinessHistoryClearsInvalidPayload({
      file,
      compiled,
      now,
      name: 'full-readiness-history-clears-stale-result',
      raw: JSON.stringify(
        buildFullReadinessHistoryResult({ finishedAt: '2026-06-30T11:59:59.000Z' })
      )
    });
    assertFullReadinessHistoryClearsInvalidPayload({
      file,
      compiled,
      now,
      name: 'full-readiness-history-clears-future-result',
      raw: JSON.stringify(
        buildFullReadinessHistoryResult({ finishedAt: '2026-07-01T12:06:00.000Z' })
      )
    });
  } catch (error) {
    failures.push({
      name: 'full-readiness-history-behavior-check',
      file,
      reason: error instanceof Error ? error.message : String(error)
    });
  }
}

function assertFullReadinessHistoryReturnsFreshResult({ file, compiled, now }) {
  const storage = createMemoryStorage();
  const { loadLastFullAutomationReadinessResult } = loadFullReadinessHistoryModule({
    compiled,
    now,
    storage
  });
  storage.setItem(
    fullReadinessHistoryStorageKey,
    JSON.stringify(
      buildFullReadinessHistoryResult({
        finishedAt: '2026-07-01T11:58:00.000Z',
        failedSections: [{ title: '平台业务 API 证据', nextAction: 'run smoke' }],
        nextActions: [' run full-ready ', ' run smoke '],
        repairSteps: [{ status: 'error', title: '修复平台证据', action: 'run smoke' }],
        automationEvidenceChecks: [
          {
            key: 'platform_business_api',
            label: '平台业务 API 证据',
            status: 'normal',
            message: 'passed',
            nextActions: [' keep ']
          }
        ],
        appleWebRuntimeChecks: [
          {
            key: 'apple_login_page',
            status: 'warning',
            message: 'manual verification required'
          }
        ],
        productionDatabaseChecks: [{ key: 'db', status: 'error', message: 'unreachable' }],
        smokeInputDefaultTargetDir: '/secure',
        smokeInputFillPlan: [
          {
            key: 'platform_business_api',
            label: '平台业务 API 全覆盖 smoke',
            status: 'needs_real_values',
            path: '/secure/platform-business-api-smoke.json',
            pathArg: '--platform-business-api-input',
            envKey: 'PLATFORM_BUSINESS_API_SMOKE_INPUT',
            smokeCommand:
              "npm run platform-business-api:smoke -- --input '/secure/platform-business-api-smoke.json' ",
            guidance: ' fill production-equivalent values ',
            placeholderPaths: [' $.adminBearerToken '],
            missingRequiredPaths: [],
            fullAutoWarnings: [' requireFullCoverage must be true ']
          }
        ]
      })
    )
  );

  const result = loadLastFullAutomationReadinessResult();
  if (!result) {
    failures.push({
      name: 'full-readiness-history-keeps-fresh-result',
      file,
      reason: 'fresh result returned null'
    });
    return;
  }
  if (storage.removedKeys.includes(fullReadinessHistoryStorageKey)) {
    failures.push({
      name: 'full-readiness-history-keeps-fresh-result',
      file,
      reason: 'fresh result was removed from localStorage'
    });
  }
  if (result.automationEvidenceChecks?.[0]?.nextActions?.[0] !== 'keep') {
    failures.push({
      name: 'full-readiness-history-parses-status-check-actions',
      file,
      reason: 'status check nextActions were not sanitized and preserved'
    });
  }
  if (result.nextActions?.[0] !== 'run full-ready' || result.nextActions?.[1] !== 'run smoke') {
    failures.push({
      name: 'full-readiness-history-parses-top-level-next-actions',
      file,
      reason: 'top-level nextActions were not sanitized and preserved'
    });
  }
  if (result.appleWebRuntimeChecks?.[0]?.label !== 'apple_login_page') {
    failures.push({
      name: 'full-readiness-history-parses-status-check-label-fallback',
      file,
      reason: 'status check label fallback did not use the key'
    });
  }
  if (result.smokeInputFillPlan?.[0]?.placeholderPaths?.[0] !== '$.adminBearerToken') {
    failures.push({
      name: 'full-readiness-history-parses-smoke-fill-plan',
      file,
      reason: 'smoke input fill plan was not sanitized and preserved'
    });
  }
  if (
    result.smokeInputFillPlan?.[0]?.smokeCommand !==
    "npm run platform-business-api:smoke -- --input '/secure/platform-business-api-smoke.json'"
  ) {
    failures.push({
      name: 'full-readiness-history-parses-smoke-command',
      file,
      reason: 'smoke command was not sanitized and preserved'
    });
  }
  if (result.smokeInputDefaultTargetDir !== '/secure') {
    failures.push({
      name: 'full-readiness-history-parses-smoke-input-default-dir',
      file,
      reason: 'smoke input default target directory was not preserved'
    });
  }
}

function assertFullReadinessHistoryClearsInvalidPayload({ file, compiled, now, name, raw }) {
  const storage = createMemoryStorage();
  const { loadLastFullAutomationReadinessResult } = loadFullReadinessHistoryModule({
    compiled,
    now,
    storage
  });
  storage.setItem(fullReadinessHistoryStorageKey, raw);

  const result = loadLastFullAutomationReadinessResult();
  if (result !== null) {
    failures.push({
      name,
      file,
      reason: 'invalid or stale history returned a result instead of null'
    });
  }
  if (storage.getItem(fullReadinessHistoryStorageKey) !== null) {
    failures.push({
      name,
      file,
      reason: 'invalid or stale history was not removed from localStorage'
    });
  }
}

function loadFullReadinessHistoryModule({ compiled, now, storage }) {
  const exports = {};
  const module = { exports };
  const context = {
    Date: createFixedDate(now),
    JSON,
    Number,
    Set,
    exports,
    module,
    window: { localStorage: storage }
  };
  vm.runInNewContext(compiled, context, {
    filename: 'apps/admin/src/utils/fullAutomationReadinessHistory.ts'
  });
  return module.exports;
}

function createMemoryStorage() {
  const values = new Map();
  return {
    removedKeys: [],
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      this.removedKeys.push(key);
      values.delete(key);
    }
  };
}

function createFixedDate(now) {
  const RealDate = Date;
  return class FixedDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }

    static now() {
      return now;
    }

    static parse(value) {
      return RealDate.parse(value);
    }

    static UTC(...args) {
      return RealDate.UTC(...args);
    }
  };
}

function buildFullReadinessHistoryResult(overrides = {}) {
  return {
    ok: false,
    status: 'error',
    exitCode: 1,
    signal: null,
    command: 'node',
    args: ['scripts/full-automation-readiness.mjs', '--json'],
    stdoutTail: '',
    stderrTail: '',
    outputTail: '',
    startedAt: '2026-07-01T11:57:00.000Z',
    finishedAt: '2026-07-01T11:58:00.000Z',
    latencyMs: 1000,
    message: 'strict gate failed',
    failedSections: [],
    repairSteps: [],
    automationEvidenceChecks: [],
    productionDatabaseChecks: [],
    appleWebRuntimeChecks: [],
    smokeInputFillPlan: [],
    smokeInputChecks: [],
    ...overrides
  };
}
