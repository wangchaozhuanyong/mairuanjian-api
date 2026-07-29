#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const checks = [
  {
    name: 'topup-workbench-services-use-activation-data',
    file: 'apps/api/src/id-business-v2/balances/id-business-v2-topup-workbench.service.ts',
    includes: [
      'activations:',
      "activation.status === 'active'",
      'activation.dueAt.getTime() > evaluatedAt.getTime()',
      'historicalServices',
      'currentServices',
      'serviceDataAvailable: true'
    ],
    excludes: ['serviceDataAvailable: false']
  },
  {
    name: 'topup-workbench-opens-complete-account-records',
    files: [
      'apps/admin/src/v2/features/topups/V2TopupWorkbenchView.vue',
      'apps/admin/src/v2/features/topups/useTopupWorkbenchPage.ts',
      'apps/admin/src/v2/features/topups/components/V2TopupWorkbenchList.vue'
    ],
    includes: [
      "openAccountRecords(row, 'giftCards')",
      "openAccountRecords(row, 'ledger')",
      "path: '/v2/records/topups'",
      'accountId: account.id',
      'item.historicalServices.length',
      'row.currentServices.length'
    ],
    excludes: ['<el-tag type="info" effect="plain">未接入</el-tag>']
  },
  {
    name: 'topup-credit-is-manual-json-only',
    files: [
      'apps/admin/src/v2/features/topups/V2TopupWorkbenchView.vue',
      'apps/admin/src/v2/features/topups/useTopupWorkbenchPage.ts',
      'apps/admin/src/v2/features/topups/components/V2TopupWorkbenchDialogs.vue'
    ],
    includes: [
      '请手工核对卡号、面值、汇率和供应商',
      'confirm-text="确认入账"',
      'placeholder="手工输入礼品卡号"',
      'idBusinessV2BalancesApi.confirmGiftCardCredit'
    ],
    excludes: ['OCR', 'ocr-candidates', 'el-upload', 'recognizeGiftCard']
  },
  {
    name: 'v2-routes-have-no-scope-or-development-stage',
    file: 'apps/admin/src/v2/router/routes.ts',
    includes: ["path: '/v2'", "status: 'ready'"],
    excludes: ['V2ScopeView', 'implementationStage', 'Stage ', "path: 'scope'"]
  },
  {
    name: 'topup-records-apply-and-display-account-scope',
    files: [
      'apps/admin/src/v2/features/topup-records/V2TopupRecordsView.vue',
      'apps/admin/src/v2/features/topup-records/useTopupRecordsPage.ts'
    ],
    includes: [
      'readAccountId(route.query.accountId)',
      'accountId: filters.accountId || undefined',
      '完整加卡和余额流水均按该 ID 筛选',
      'clearAccountScope',
      'tab: activeTab.value'
    ]
  },
  {
    name: 'renewals-use-permission-guarded-manual-order-entry',
    files: [
      'apps/admin/src/v2/features/renewals/V2RenewalsView.vue',
      'apps/admin/src/v2/features/renewals/useRenewalsPage.ts',
      'apps/admin/src/v2/features/renewals/components/V2RenewalOrderDrawer.vue'
    ],
    includes: [
      "hasUserPermission(authStore.user, 'apple.renewal_task.update')",
      "hasUserPermission(authStore.user, 'apple.order.create')",
      '@click="openRenewalDrawer(row)"',
      'title="录入续费订单"',
      'renewal.customer.id',
      'renewal.account.appleIdMasked',
      'renewal.account.country.name',
      'renewal.maskedWebsiteAccount',
      'renewal.account.currentBalance',
      'v-model:service-option-id="form.serviceOptionId"',
      'idBusinessV2RenewalsApi.createManualRenewal',
      '立即扣减系统 ID 余额',
      'result.balance.before',
      'result.balance.after'
    ],
    excludes: [
      'idBusinessV2CustomersApi.revealPhone',
      'idBusinessV2AccountsApi.revealSecret',
      'submitManualInput',
      'retryWorker'
    ]
  },
  {
    name: 'acceptance-matrix-has-all-excel-sheets-and-truthful-states',
    file: 'docs/V2_EXCEL_ACCEPTANCE_MATRIX.md',
    includes: [
      '仪表盘',
      '工作台-续费操作',
      '工作台-订单录入',
      '工作台-加卡',
      'ID录入',
      '订单管理',
      '客户记录',
      '加卡记录',
      '开通记录',
      '汇率采集',
      '选项设置',
      'deferred_by_excel',
      'implemented_pending_runtime',
      'in_progress',
      '`pass`',
      'v2801_acceptance'
    ]
  },
  {
    name: 'v2-scope-limits-external-automation-to-exchange-rates',
    file: 'docs/V2_PRODUCT_SCOPE.md',
    includes: [
      'V2 的 Apple 和订单业务是纯手工台账',
      '不运行 Apple Worker',
      '不做 OCR',
      '唯一联网自动化例外是汇率模块',
      '按数据库设置定时采集 Binance、OKX',
      '自动带入现有资料'
    ],
    excludes: ['支持拖入图片并识别礼品卡代码']
  },
  {
    name: 'manual-exchange-ledger-has-api-page-and-immutable-migration',
    file: 'package.json',
    includes: ['"check:v2-manual-runtime"', '"build:v2"'],
    excludes: [
      '"acceptance:v2-stage2701"',
      '"acceptance:v2-stage2706"',
      '"acceptance:v2-stage2803:production"'
    ]
  },
  {
    name: 'renewal-source-link-and-manual-runtime-are-verified',
    file: 'docs/V2_EXCEL_ACCEPTANCE_MATRIX.md',
    includes: [
      '续费新旧开通记录唯一关联',
      '汇率改为纯手工录入',
      'V2 前后端独立启动与生产构建',
      '`implemented_pending_runtime`'
    ]
  }
];

let failures = 0;
for (const check of checks) {
  let source = '';
  try {
    source = (check.files ?? [check.file]).map((file) => readFileSync(file, 'utf8')).join('\n');
  } catch (error) {
    failures += 1;
    console.error(`[FAIL] ${check.name}: ${error.message}`);
    continue;
  }

  const missing = (check.includes ?? []).filter((value) => !source.includes(value));
  const forbidden = (check.excludes ?? []).filter((value) => source.includes(value));
  if (missing.length || forbidden.length) {
    failures += 1;
    console.error(
      `[FAIL] ${check.name}: missing=${JSON.stringify(missing)} forbidden=${JSON.stringify(forbidden)}`
    );
    continue;
  }
  console.log(`[PASS] ${check.name}`);
}

if (failures) {
  console.error(`[V2 Excel implementation] FAILED: ${failures}/${checks.length} checks failed`);
  process.exit(1);
}
console.log(`[V2 Excel implementation] PASSED: ${checks.length} checks`);
