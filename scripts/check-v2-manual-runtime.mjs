#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const requireBuild = process.argv.includes('--require-build');
const failures = [];

const sourceChecks = [
  {
    name: 'v2-api-entry-is-isolated-and-forces-manual-mode',
    file: 'apps/api/src/v2-app.module.ts',
    includes: ['V2AuthModule', 'IdBusinessV2Module', 'validateV2Env'],
    excludes: ["from './app.module'", 'AppleAutomationTasksModule', 'BullModule']
  },
  {
    name: 'v2-runtime-keeps-apple-manual-but-enables-exchange-cron',
    file: 'apps/api/src/config/v2-env.validation.ts',
    includes: [
      "FIRST_RELEASE_MODE: 'semi_auto'",
      "APPLE_WEB_CHECK_WORKER_ENABLED: 'false'",
      "APPLE_ACTION_WORKER_DISABLED: 'true'",
      "ID_BUSINESS_V2_APPLE_WORKER_ENABLED: 'false'",
      "ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED: 'true'",
      "ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP: 'false'",
      "ID_BUSINESS_V2_FREE_MANUAL_MODE: 'false'",
      "APPLE_BALANCE_WORKER_DISABLED: 'true'",
      "APPLE_GIFT_CARD_OCR_ENABLED: 'false'"
    ]
  },
  {
    name: 'v2-renewal-module-registers-only-manual-services',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-renewals.module.ts',
    includes: ['IdBusinessV2ManualRenewalService', 'IdBusinessV2RenewalsService'],
    excludes: ['Worker', 'Settlement', 'ManualInput']
  },
  {
    name: 'v2-exchange-api-separates-automatic-and-manual-records',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.controller.ts',
    includes: [
      "@Post('manual-entries')",
      "@Get('manual-entries')",
      "'apple.exchange_rate.create'",
      "@Post('collect')",
      "@Post('cron')",
      '@Public()',
      "@Get('runtime')",
      "@Patch('settings')",
      "'apple.exchange_rate.collect'",
      "'apple.exchange_rate.manage'"
    ]
  },
  {
    name: 'v2-exchange-module-registers-only-exchange-automation',
    file: 'apps/api/src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.module.ts',
    includes: [
      'IdBusinessV2ExchangeRatesService',
      'IdBusinessV2BinanceOtcCollector',
      'IdBusinessV2OkxOtcCollector',
      'IdBusinessV2ExchangeRateWorker',
      'IdBusinessV2ExchangeRateCronService',
      'IdBusinessV2ExchangeRateRetentionService'
    ],
    excludes: ['AppleAction', 'AppleWeb', 'GiftCardOcr']
  },
  {
    name: 'v2-exchange-page-separates-automatic-and-manual-history',
    files: [
      'apps/admin/src/v2/features/exchange-rates/V2ExchangeRatesView.vue',
      'apps/admin/src/v2/features/exchange-rates/components/V2ExchangeRateTabs.vue'
    ],
    includes: ['立即采集', '自动采集记录', '人工记录', '采集设置', '数据保留'],
    excludes: ['员工手工录入']
  },
  {
    name: 'v2-topup-page-is-manual-without-image-or-ocr',
    files: [
      'apps/admin/src/v2/features/topups/V2TopupWorkbenchView.vue',
      'apps/admin/src/v2/features/topups/components/V2TopupWorkbenchDialogs.vue'
    ],
    includes: ['确认入账', 'placeholder="手工输入礼品卡号"'],
    excludes: ['ocr-candidates', 'el-upload', 'recognizeGiftCard']
  },
  {
    name: 'v2-renewal-persists-source-link',
    file: 'apps/api/src/id-business-v2/renewals/id-business-v2-manual-renewal.service.ts',
    includes: ['renewedFromActivationId: sourceActivation.id'],
    excludes: ['retryWorker', 'submitManualInput']
  },
  {
    name: 'v2-renewal-workbench-excludes-already-renewed-source',
    file: 'apps/api/src/id-business-v2/activations/id-business-v2-activation-status.service.ts',
    includes: ['renewedBy:', 'is: null']
  },
  {
    name: 'v2-manual-renewal-link-is-migrated',
    file: 'apps/api/prisma/migrations/20260726210000_id_business_v2_manual_renewal_link/migration.sql',
    includes: ['"renewed_from_activation_id" UUID', 'CREATE UNIQUE INDEX', 'ON DELETE RESTRICT']
  },
  {
    name: 'v2-manual-exchange-ledger-is-migrated-and-immutable',
    file: 'apps/api/prisma/migrations/20260726200000_id_business_v2_manual_exchange_rates/migration.sql',
    includes: [
      'id_business_v2_exchange_rate_entries',
      'combined_merchant_buy_average_rate_to_rmb',
      'mid_rate_to_rmb',
      'V2 manual exchange-rate entry is immutable',
      "'apple.exchange_rate.create'",
      "'apple.exchange_rate.collect'"
    ]
  },
  {
    name: 'v2-seed-keeps-manual-entry-and-real-collection-permissions',
    file: 'apps/api/prisma/seed.ts',
    includes: [
      "'apple.exchange_rate.create'",
      "'apple.exchange_rate.collect'",
      "'apple.exchange_rate.manage'"
    ]
  },
  {
    name: 'v2-frontend-has-an-independent-entry-and-build',
    file: 'apps/admin/package.json',
    includes: [
      '"dev:v2": "vite --config vite.v2.config.ts --host 0.0.0.0"',
      '"build:v2": "vue-tsc -b && vite build --config vite.v2.config.ts"'
    ]
  },
  {
    name: 'v2-backend-has-an-independent-entry-and-build',
    file: 'apps/api/package.json',
    includes: [
      '"dev:v2": "nest start --watch --entryFile main-v2"',
      '"build:v2": "tsc -p tsconfig.v2.build.json"'
    ]
  },
  {
    name: 'v2-layout-keeps-only-explicit-draft-page-in-memory',
    file: 'apps/admin/src/v2/layouts/V2AdminLayout.vue',
    includes: [
      'v-slot="{ Component: ViewComponent, route: viewRoute }"',
      '<KeepAlive :max="V2_PAGE_CACHE_LIMIT">',
      'v-if="viewRoute.meta.keepAlive"',
      ':key="String(viewRoute.name ?? viewRoute.path)"',
      "'keepAlive' in module && module.keepAlive === true"
    ],
    excludes: ['const V2_PAGE_CACHE_LIMIT = v2ModuleDefinitions.length;']
  },
  {
    name: 'v2-exchange-polling-follows-page-mount-lifetime',
    file: 'apps/admin/src/v2/features/exchange-rates/useExchangeRatesPage.ts',
    includes: ['onMounted(startPolling);', 'onBeforeUnmount(stopPolling);'],
    excludes: ['onActivated(startPolling);', 'onDeactivated(stopPolling);']
  },
  {
    name: 'v2-order-entry-pauses-deferred-work-without-clearing-draft',
    files: [
      'apps/admin/src/v2/features/order-entry/V2OrderEntryView.vue',
      'apps/admin/src/v2/features/order-entry/useOrderEntryPage.ts'
    ],
    includes: ['function stopDeferredTasks()', 'onDeactivated(stopDeferredTasks);'],
    excludes: ['onDeactivated(resetForm)']
  },
  {
    name: 'v2-service-option-uses-global-category-country-amount-and-derived-currency',
    file: 'apps/api/src/id-business-v2/options/id-business-v2-options.constants.ts',
    includes: [
      "type: 'business_category'",
      "type: 'service'",
      "parentType: 'business_category'",
      'requiresCountry: true',
      'supportsBusinessAmount: true'
    ]
  },
  {
    name: 'v2-service-option-migration-preserves-and-detaches-old-categories',
    file: 'apps/api/prisma/migrations/20260727120000_id_business_v2_service_country_amount_currency/migration.sql',
    includes: [
      '"country_option_id" UUID',
      '"business_amount" DECIMAL(18, 4)',
      '"currency_code" VARCHAR(3)',
      'WHERE "type" = \'business_category\''
    ]
  }
];

for (const check of sourceChecks) {
  const checkFiles = check.files ?? [check.file];
  const sources = checkFiles.map(readProjectFile);
  if (sources.some((source) => source === null)) continue;
  const source = sources.join('\n');

  const missing = (check.includes ?? []).filter((text) => !source.includes(text));
  const forbidden = (check.excludes ?? []).filter((text) => source.includes(text));
  if (missing.length || forbidden.length) {
    failures.push(
      `${check.name}: missing=${JSON.stringify(missing)} forbidden=${JSON.stringify(forbidden)}`
    );
    continue;
  }
  console.log(`[PASS] ${check.name}`);
}

checkExchangeCollectors();
checkNoV2DraftPersistence();
checkBuildArtifacts();

if (failures.length) {
  console.error(`V2 manual runtime check failed (${failures.length}):`);
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log(`[V2 manual runtime] PASSED: ${sourceChecks.length} source checks`);

function readProjectFile(file) {
  const absolutePath = path.join(rootDir, file);
  if (!existsSync(absolutePath)) {
    failures.push(`${file}: missing file`);
    return null;
  }
  return readFileSync(absolutePath, 'utf8');
}

function checkExchangeCollectors() {
  const directory = path.join(rootDir, 'apps/api/src/id-business-v2/exchange-rates');
  const requiredFiles = [
    'id-business-v2-binance-otc.collector.ts',
    'id-business-v2-okx-otc.collector.ts',
    'id-business-v2-otc-average.service.ts',
    'id-business-v2-exchange-rate-persistence.service.ts',
    'id-business-v2-exchange-rate.worker.ts'
  ];
  const availableFiles = new Set(readdirSync(directory));
  const missingFiles = requiredFiles.filter((file) => !availableFiles.has(file));
  if (missingFiles.length) {
    failures.push(`exchange-rate collector files are missing: ${missingFiles.join(', ')}`);
    return;
  }
  console.log('[PASS] v2-exchange-collector-files-are-isolated');
}

function checkNoV2DraftPersistence() {
  const persistedDraftPattern = /\b(?:localStorage|sessionStorage|indexedDB)\b/;
  const draftSourceDirectories = ['features', 'layouts', 'composables'].map((directory) =>
    path.join(rootDir, 'apps/admin/src/v2', directory)
  );
  const offendingFiles = draftSourceDirectories
    .flatMap(listFiles)
    .filter((file) => /\.(?:ts|vue)$/.test(file))
    .filter((file) => persistedDraftPattern.test(readFileSync(file, 'utf8')))
    .map((file) => path.relative(rootDir, file));
  if (offendingFiles.length) {
    failures.push(`V2 draft source uses browser persistence: ${offendingFiles.join(', ')}`);
    return;
  }
  console.log('[PASS] v2-drafts-have-no-browser-persistence');
}

function checkBuildArtifacts() {
  const apiBuildDir = path.join(rootDir, 'apps/api/dist-v2');
  const adminBuildDir = path.join(rootDir, 'apps/admin/dist-v2');
  if (!existsSync(apiBuildDir) || !existsSync(adminBuildDir)) {
    if (requireBuild) {
      failures.push('independent V2 build artifacts are required but missing');
    } else {
      console.log('[SKIP] independent V2 build artifacts are not present');
    }
    return;
  }

  const forbiddenApiPattern = /(apple-automation|apple-web-check|renewal\.worker|gift-card-ocr)/i;
  const apiFiles = listFiles(apiBuildDir).map((file) => path.relative(apiBuildDir, file));
  const forbiddenApiFiles = apiFiles.filter((file) => forbiddenApiPattern.test(file));
  if (forbiddenApiFiles.length) {
    failures.push(`API V2 build contains automation files: ${forbiddenApiFiles.join(', ')}`);
  } else {
    console.log('[PASS] v2-api-build-has-no-apple-or-ocr-automation');
  }

  const adminIndex = path.join(adminBuildDir, 'index.html');
  if (!existsSync(adminIndex)) {
    failures.push('admin V2 build is missing dist-v2/index.html');
  } else {
    console.log('[PASS] v2-admin-build-has-index-entry');
  }

  const forbiddenAdminPattern = /(?:^|\/)(?:Apple|Code|AdminLayout)[^/]*\.js$/;
  const adminFiles = listFiles(adminBuildDir).map((file) => path.relative(adminBuildDir, file));
  const forbiddenAdminFiles = adminFiles.filter((file) => forbiddenAdminPattern.test(file));
  if (forbiddenAdminFiles.length) {
    failures.push(`admin V2 build contains legacy page chunks: ${forbiddenAdminFiles.join(', ')}`);
  } else {
    console.log('[PASS] v2-admin-build-has-no-legacy-page-chunks');
  }
}

function listFiles(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const file = path.join(directory, entry);
    return statSync(file).isDirectory() ? listFiles(file) : [file];
  });
}
