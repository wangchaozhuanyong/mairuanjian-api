import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const adminSrcDir = path.join(rootDir, 'apps/admin/src');
const viewsDir = path.join(adminSrcDir, 'views');
const v2ViewsDir = path.join(adminSrcDir, 'v2/views');

function walkVueFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      return walkVueFiles(filePath);
    }

    return filePath.endsWith('.vue') ? [filePath] : [];
  });
}

function readProjectFile(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), 'utf8');
}

function toProjectPath(filePath) {
  return path.relative(rootDir, filePath).split(path.sep).join('/');
}

function missingSnippets(source, snippets) {
  return snippets.filter((snippet) => !source.includes(snippet));
}

function createSourceCheck(name, sourceChecks) {
  const details = sourceChecks.flatMap(({ label, source, snippets }) =>
    missingSnippets(source, snippets).map((snippet) => `${label}: ${snippet}`)
  );

  return {
    name,
    ok: details.length === 0,
    details
  };
}

const viewFiles = walkVueFiles(viewsDir).sort((a, b) =>
  toProjectPath(a).localeCompare(toProjectPath(b))
);
const v2ViewFiles = walkVueFiles(v2ViewsDir).sort((a, b) =>
  toProjectPath(a).localeCompare(toProjectPath(b))
);
const v2VueFiles = walkVueFiles(path.join(adminSrcDir, 'v2')).sort((a, b) =>
  toProjectPath(a).localeCompare(toProjectPath(b))
);
const v2TopLabelForms = v2VueFiles
  .filter((filePath) => /label-position\s*=\s*["']top["']/.test(fs.readFileSync(filePath, 'utf8')))
  .map(toProjectPath);
const v2FormsWithoutRightAsterisk = v2VueFiles.flatMap((filePath) => {
  const source = fs.readFileSync(filePath, 'utf8');
  return [...source.matchAll(/<el-form(?=\s|>)[\s\S]*?>/g)].flatMap((match, index) =>
    /require-asterisk-position\s*=\s*["']right["']/.test(match[0])
      ? []
      : [`${toProjectPath(filePath)}: el-form ${index + 1}`]
  );
});

const riskyToastOnlyViews = [];

for (const filePath of viewFiles) {
  const source = fs.readFileSync(filePath, 'utf8');
  const hasListSurface = source.includes('<el-table') || source.includes('mobile-record-list');
  const hasToastOnlyLoadCatch = /catch \(error\)[\s\S]{0,240}ElMessage\.error/.test(source);
  const hasPersistentErrorState =
    source.includes('ListRequestError') ||
    source.includes('<AppState') ||
    source.includes('AppState from') ||
    /<AppCard[\s\S]{0,160}(?:error|:error)=/.test(source);

  if (hasListSurface && hasToastOnlyLoadCatch && !hasPersistentErrorState) {
    riskyToastOnlyViews.push(toProjectPath(filePath));
  }
}

const tableToolbarSource = readProjectFile('apps/admin/src/components/ui/TableToolbar.vue');
const mainCssSource = readProjectFile('apps/admin/src/styles/main.css');
const mainSource = readProjectFile('apps/admin/src/main.ts');
const appSource = readProjectFile('apps/admin/src/App.vue');
const routerSource = readProjectFile('apps/admin/src/router/index.ts');
const layoutSource = readProjectFile('apps/admin/src/layouts/AdminLayout.vue');
const modulesSource = readProjectFile('apps/admin/src/config/modules.ts');
const permissionsSource = readProjectFile('apps/admin/src/utils/permissions.ts');
const loginSource = readProjectFile('apps/admin/src/views/auth/LoginView.vue');
const sourcePlatformsSource = readProjectFile(
  'apps/admin/src/views/common/SourcePlatformsView.vue'
);
const apiClientSource = readProjectFile('apps/admin/src/api/client.ts');
const authSessionSource = readProjectFile('apps/admin/src/auth/session.ts');
const featureHelpSource = readProjectFile('apps/admin/src/components/ui/FeatureHelp.vue');
const appButtonSource = readProjectFile('apps/admin/src/components/ui/AppButton.vue');
const elementPlusSource = readProjectFile('apps/admin/src/plugins/element-plus.ts');
const v2MainSource = readProjectFile('apps/admin/src/v2-main.ts');
const v2ViteConfigSource = readProjectFile('apps/admin/vite.v2.config.ts');
const v2BaseCssSource = readProjectFile('apps/admin/src/v2/styles/base.css');
const v2ShellCssSource = readProjectFile('apps/admin/src/v2/styles/v2.css');
const v2RecordsCssSource = readProjectFile('apps/admin/src/v2/styles/records.css');
const v2RenewalsCssSource = readProjectFile('apps/admin/src/v2/styles/renewals.css');
const v2TopupRecordsCssSource = readProjectFile('apps/admin/src/v2/styles/topup-records.css');
const v2TopupWorkbenchCssSource = readProjectFile('apps/admin/src/v2/styles/topup-workbench.css');
const v2ExchangeRatesCssSource = readProjectFile('apps/admin/src/v2/styles/exchange-rates.css');
const v2OrdersCssSource = readProjectFile('apps/admin/src/v2/styles/orders.css');
const v2ActivationsCssSource = readProjectFile('apps/admin/src/v2/styles/activations.css');
const v2StatusStripSource = readProjectFile('apps/admin/src/v2/components/V2StatusStrip.vue');
const v2SectionHeadingSource = readProjectFile('apps/admin/src/v2/components/V2SectionHeading.vue');
const v2PaginationLabelSource = readProjectFile('apps/admin/src/v2/directives/paginationLabel.ts');
const v2LoginSource = readProjectFile('apps/admin/src/v2/views/V2LoginView.vue');
const v2OrderEntrySource = readProjectFile(
  'apps/admin/src/v2/features/order-entry/V2OrderEntryView.vue'
);
const v2QuickCustomerSource = readProjectFile(
  'apps/admin/src/v2/features/order-entry/components/V2QuickCustomerDrawer.vue'
);
const v2OptionsSource = [
  readProjectFile('apps/admin/src/v2/features/options/V2OptionsView.vue'),
  readProjectFile('apps/admin/src/v2/features/options/options.css')
].join('\n');
const v2TopupRecordsSource = readProjectFile(
  'apps/admin/src/v2/features/topup-records/V2TopupRecordsView.vue'
);
const uiDesignSource = readProjectFile('docs/UI_DESIGN.md');
const v2PaginationViewsMissingLabel = v2ViewFiles
  .filter((filePath) => {
    const source = fs.readFileSync(filePath, 'utf8');
    return source.includes('<el-pagination') && !source.includes('v-pagination-label');
  })
  .map(toProjectPath);
const v2TableViewsMissingScrollAffordance = v2ViewFiles
  .filter((filePath) => {
    const source = fs.readFileSync(filePath, 'utf8');
    return source.includes('<el-table') && !source.includes('scrollbar-always-on');
  })
  .map(toProjectPath);

const v2ResponsiveBoundaryChecks = [
  ['v2-shell', v2ShellCssSource, '@media (max-width: 900px)', '@media (max-width: 760px)'],
  ['records', v2RecordsCssSource, '@media (max-width: 900px)', '@media (max-width: 760px)'],
  ['renewals', v2RenewalsCssSource, '@media (max-width: 900px)', ''],
  [
    'topup-records',
    v2TopupRecordsCssSource,
    '@media (max-width: 900px)',
    '@media (max-width: 760px)'
  ],
  [
    'topup-workbench',
    v2TopupWorkbenchCssSource,
    '@media (max-width: 900px)',
    '@media (max-width: 760px)'
  ],
  [
    'exchange-rates',
    v2ExchangeRatesCssSource,
    '@media (max-width: 900px)',
    '@media (max-width: 720px)'
  ],
  ['orders', v2OrdersCssSource, '@media (max-width: 900px)', '@media (max-width: 760px)'],
  ['activations', v2ActivationsCssSource, '@media (max-width: 900px)', '@media (max-width: 760px)'],
  ['options', v2OptionsSource, '@media (max-width: 1050px)', '@media (max-width: 760px)']
].map(([label, source, required, forbidden]) => ({
  ok: source.includes(required) && (!forbidden || !source.includes(forbidden)),
  message: `${label}: 平板断点必须覆盖 900px，选项双栏需在 1050px 折叠`
}));

const v2LayoutHelpChecks = [
  {
    ok: elementPlusSource.includes('fit: true') && !elementPlusSource.includes('fit: false'),
    message: 'Element Plus V2 表格必须默认自动填满容器'
  },
  {
    ok:
      v2StatusStripSource.includes('display: grid') &&
      v2StatusStripSource.includes('repeat(var(--v2-status-columns), minmax(0, 1fr))') &&
      v2StatusStripSource.includes('grid-template-columns: repeat(2, minmax(0, 1fr))') &&
      !v2StatusStripSource.includes('overflow-x: auto'),
    message: 'V2 状态统计条必须使用无横向滚动的响应式等宽网格'
  },
  {
    ok:
      v2RenewalsCssSource.includes('minmax(320px, 1fr)') &&
      !v2RenewalsCssSource.includes('repeat(4, minmax(135px, 170px))'),
    message: '续费筛选栏禁止恢复多余网格轨道'
  },
  {
    ok:
      v2SectionHeadingSource.includes('FeatureHelp') &&
      v2SectionHeadingSource.includes("level?: 'h2' | 'h3'") &&
      v2SectionHeadingSource.includes('<slot name="actions" />'),
    message: 'V2 共享标题必须保留标题层级、帮助说明和真实操作插槽'
  },
  {
    ok:
      featureHelpSource.includes('@keydown.esc.stop.prevent="close"') &&
      featureHelpSource.includes('const pinned = ref(false)') &&
      v2BaseCssSource.includes('.feature-help') &&
      v2BaseCssSource.includes('min-width: 32px') &&
      (v2MainSource.includes('popover/style/css.mjs') ||
        (v2ViteConfigSource.includes('ElementPlusResolver') &&
          v2ViteConfigSource.includes("importStyle: 'css'"))),
    message: 'V2 问号帮助必须支持 Esc、32px 触发区和浮层样式'
  },
  {
    ok:
      v2OrderEntrySource.includes('<V2SectionHeading') &&
      !v2OrderEntrySource.includes('title="重置表单"') &&
      !v2OrderEntrySource.includes('title="重新匹配"'),
    message: '订单录入说明必须进入问号，且不得恢复两个冗余图标按钮'
  },
  {
    ok: v2OptionsSource.includes('<FeatureHelp') && v2TopupRecordsSource.includes('<FeatureHelp'),
    message: '选项设置和加卡记录的上下文说明必须使用问号帮助'
  },
  {
    ok:
      uiDesignSource.includes('标题 + 问号说明') &&
      uiDesignSource.includes('幽灵列') &&
      uiDesignSource.includes('状态统计条桌面端使用等宽网格') &&
      uiDesignSource.includes('V2 表单字段标签必须位于控件左侧') &&
      uiDesignSource.includes('必填星号必须紧跟字段标题右侧'),
    message: 'UI 设计规范必须保留标题说明、工具栏占宽、状态条和表单标签规则'
  }
];

const checks = [
  {
    name: 'persistent-list-load-errors',
    ok: riskyToastOnlyViews.length === 0,
    details: riskyToastOnlyViews
  },
  {
    name: 'mobile-toolbar-collapses-secondary-filters',
    ok:
      tableToolbarSource.includes('table-toolbar__filter-toggle') &&
      tableToolbarSource.includes('table-toolbar__filters') &&
      tableToolbarSource.includes('table-toolbar__mobile-more') &&
      mainCssSource.includes('.table-toolbar__filters.is-open') &&
      mainCssSource.includes('.table-toolbar__desktop-ops') &&
      mainCssSource.includes('.table-toolbar__mobile-more')
  },
  {
    name: 'route-and-runtime-error-boundaries',
    ok:
      mainSource.includes('app.config.errorHandler') &&
      mainSource.includes("window.addEventListener('error'") &&
      mainSource.includes("window.addEventListener('unhandledrejection'") &&
      appSource.includes('currentRouteLoadError') &&
      appSource.includes('currentRuntimeError') &&
      routerSource.includes('router.onError')
  },
  {
    name: 'help-and-icon-accessibility',
    ok:
      featureHelpSource.includes('type="button"') &&
      featureHelpSource.includes('@keydown.enter.prevent') &&
      featureHelpSource.includes('@keydown.space.prevent') &&
      appButtonSource.includes('aria-label') &&
      appButtonSource.includes('iconOnly')
  },
  {
    name: 'v2-layout-and-title-help',
    ok: v2LayoutHelpChecks.every((check) => check.ok),
    details: v2LayoutHelpChecks.filter((check) => !check.ok).map((check) => check.message)
  },
  {
    name: 'v2-tablet-responsive-boundary',
    ok: v2ResponsiveBoundaryChecks.every((check) => check.ok),
    details: v2ResponsiveBoundaryChecks.filter((check) => !check.ok).map((check) => check.message)
  },
  {
    name: 'v2-pagination-accessibility',
    ok:
      v2PaginationViewsMissingLabel.length === 0 &&
      v2PaginationLabelSource.includes("const PAGE_SIZE_LABEL = '每页条数'") &&
      v2MainSource.includes("app.directive('pagination-label', v2PaginationLabel)"),
    details: v2PaginationViewsMissingLabel
  },
  {
    name: 'v2-wide-table-scroll-affordance',
    ok: v2TableViewsMissingScrollAffordance.length === 0,
    details: v2TableViewsMissingScrollAffordance
  },
  {
    name: 'v2-horizontal-form-labels',
    ok: v2TopLabelForms.length === 0,
    details: v2TopLabelForms
  },
  {
    name: 'v2-required-asterisk-position',
    ok: v2FormsWithoutRightAsterisk.length === 0,
    details: v2FormsWithoutRightAsterisk
  },
  createSourceCheck('v2-order-entry-quick-customer', [
    {
      label: 'order-entry',
      source: v2OrderEntrySource,
      snippets: [
        '<V2QuickCustomerDrawer',
        'canCreateCustomer',
        '@created="handleCustomerCreated"',
        'form.customerId = customer.id'
      ]
    },
    {
      label: 'quick-customer-drawer',
      source: v2QuickCustomerSource,
      snippets: [
        'confirm-text="保存并选中"',
        'label-position="left"',
        'idBusinessV2CustomersApi.create',
        "emit('created', toOrderEntryCustomer(customer))"
      ]
    }
  ]),
  createSourceCheck('v2-login-health-readiness', [
    {
      label: 'login',
      source: v2LoginSource,
      snippets: [
        "systemHealthStatus = ref<'checking' | 'ready' | 'unavailable'>('checking')",
        "http.get('/health/ready', { timeout: 4000 })",
        'role="status"',
        'aria-live="polite"'
      ]
    },
    {
      label: 'api-client',
      source: apiClientSource,
      snippets: ["url.includes('/health/ready')"]
    }
  ]),
  createSourceCheck('route-permission-gates', [
    {
      label: 'router',
      source: routerSource,
      snippets: [
        'permission: getModulePermission(module)',
        'adminOnly: isModuleAdminOnly(module.key)',
        'if (!authStore.isAuthenticated)',
        'return redirectToLogin(to.fullPath)',
        'hasRoutePermission(authStore.user, to.meta.permission)',
        'isAdminOnlyRoute(to) && !canAccessAdminOnlyRoute(authStore.user)',
        "return '/403'"
      ]
    },
    {
      label: 'layout',
      source: layoutSource,
      snippets: [
        '.filter((section) => !section.adminOnly || canUseManagementSections.value)',
        'items: section.items.filter(canAccessMenuItem)',
        'function canAccessWorkspaceTab(tab: WorkspaceTab)',
        'return canAccessRoutePermission(targetRoute.meta.permission)'
      ]
    },
    {
      label: 'modules',
      source: modulesSource,
      snippets: [
        'export function getModulePermission(item: AppModuleItem)',
        'export function getModuleRequiredPermissions(key: string)',
        'adminOnly: true'
      ]
    },
    {
      label: 'permissions',
      source: permissionsSource,
      snippets: [
        "user?.roles.includes('admin')",
        'permission.every((item) => hasUserRoutePermission(user, item))',
        'PERMISSION_ALIASES'
      ]
    }
  ]),
  createSourceCheck('responsive-layout-followups', [
    {
      label: 'main-css',
      source: mainCssSource,
      snippets: [
        '@media (max-width: 1100px) and (min-width: 841px)',
        '.topbar:has(.topbar-page-actions) .global-search',
        '.el-tabs__nav-wrap::before',
        '.el-tabs__nav-wrap::after',
        'max-height: calc(100dvh - 164px)',
        'padding-bottom: calc(12px + env(safe-area-inset-bottom))'
      ]
    },
    {
      label: 'source-platforms',
      source: sourcePlatformsSource,
      snippets: ['.source-options-nav::after', 'linear-gradient(270deg']
    }
  ]),
  createSourceCheck('login-mfa-session-flow', [
    {
      label: 'login',
      source: loginSource,
      snippets: [
        'prop="mfaCode"',
        'autocomplete="one-time-code"',
        'role="alert"',
        'aria-live="assertive"',
        'await authStore.login(form.username, form.password, form.mfaCode || undefined)',
        'function getLoginRedirectPath()',
        "redirect.startsWith('/')",
        "!redirect.startsWith('//')",
        "redirect !== '/login'",
        'function getLoginErrorMessage(error: unknown)'
      ]
    },
    {
      label: 'api-client',
      source: apiClientSource,
      snippets: [
        "'MFA code is required'",
        "'MFA code is invalid'",
        'notifyAuthSessionExpired({',
        'axiosError.response?.status === 401',
        'isAuthGateBypassRequest(requestUrl)'
      ]
    },
    {
      label: 'auth-session',
      source: authSessionSource,
      snippets: [
        'clearStoredAuthSession()',
        'authSessionAbortController.abort',
        'window.dispatchEvent(',
        'AUTH_SESSION_EXPIRED_EVENT'
      ]
    },
    {
      label: 'app',
      source: appSource,
      snippets: [
        'AUTH_SESSION_EXPIRED_EVENT',
        'authStore.clearLocalSession()',
        'ElMessage.warning',
        "path: '/login'",
        'redirect: currentRoute.fullPath'
      ]
    },
    {
      label: 'layout',
      source: layoutSource,
      snippets: [
        'AUTH_SESSION_EXPIRED_EVENT',
        'handleAuthSessionExpired',
        'closeAllWorkspaceTabs()',
        'clearSmartQueryCache()'
      ]
    }
  ])
];

const failed = checks.filter((check) => !check.ok);

if (failed.length) {
  console.error('Admin UI guardrail check failed:');

  for (const check of failed) {
    console.error(`- ${check.name}`);
    if (Array.isArray(check.details) && check.details.length) {
      for (const detail of check.details) {
        console.error(`  - ${detail}`);
      }
    }
  }

  process.exitCode = 1;
} else {
  console.log(
    JSON.stringify(
      {
        ok: true,
        checks: checks.map((check) => ({
          name: check.name,
          ok: check.ok,
          count: Array.isArray(check.details) ? check.details.length : undefined
        }))
      },
      null,
      2
    )
  );
}
