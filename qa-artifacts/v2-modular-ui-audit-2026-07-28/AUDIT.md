# V2 模块化与 UI 全量审计

审计日期：2026-07-28
审计对象：`https://daichongxitong-v2.pages.dev` 与当前本地分支
视口：1440×900、1024×768、390×844

## 结论

- 10 个 V2 核心业务路由均未发现页面级横向溢出、UI 重叠、内容裁切或业务模块串台。
- 宽表格在桌面和平板端使用卡片内部横向滚动，不会撑破页面；移动端使用响应式卡片或空状态。
- 移动导航、选项类型切换和浅色主题均能正常工作。
- 本轮发现并在本地代码修复两项共性问题：
  1. 移动端按钮、输入框、下拉框、分页和帮助按钮的触控区域不足 44px。
  2. 1024px 平板端顶部栏信息过多，造成部分页面标题截断、主题文字竖排。
- 架构门禁确认：10 个前端 feature、9 个后端 domain；跨域依赖只允许经过 `public-api.ts`；禁止依赖环；超限前后端文件均为 0。

## 路由证据

| 步骤 | 页面     | 路由                        | 桌面                                  | 平板                                   | 移动                                | 结果 |
| ---- | -------- | --------------------------- | ------------------------------------- | -------------------------------------- | ----------------------------------- | ---- |
| 1    | ID 录入  | `/v2/accounts`              | `01-accounts-desktop-1440x900.png`    | `01-accounts-tablet-1024x768.png`      | `01-accounts-mobile-390x844.png`    | 通过 |
| 2    | 客户记录 | `/v2/customers`             | `02-customers-desktop-1440x900.png`   | `02-customers-tablet-1024x768.png`     | `02-customers-mobile-390x844.png`   | 通过 |
| 3    | 订单录入 | `/v2/workbench/order-entry` | `03-order-entry-desktop-1440x900.png` | `03-order-entry-tablet-1024x768.png`   | `03-order-entry-mobile-390x844.png` | 通过 |
| 4    | 订单管理 | `/v2/orders`                | `04-orders-1440x900.png`              | `04-orders-tablet-1024x768.png`        | `04-orders-390x844.png`             | 通过 |
| 5    | 续费操作 | `/v2/workbench/renewals`    | `05-renewals-1440x900.png`            | `05-renewals-tablet-1024x768.png`      | `05-renewals-390x844.png`           | 通过 |
| 6    | 加卡     | `/v2/workbench/topups`      | `06-topups-1440x900.png`              | `06-topups-tablet-1024x768.png`        | `06-topups-390x844.png`             | 通过 |
| 7    | 开通记录 | `/v2/records/activations`   | `07-activations-1440x900.png`         | `07-activations-tablet-1024x768.png`   | `07-activations-390x844.png`        | 通过 |
| 8    | 加卡记录 | `/v2/records/topups`        | `08-topup-records-1440x900.png`       | `08-topup-records-tablet-1024x768.png` | `08-topup-records-390x844.png`      | 通过 |
| 9    | 汇率记录 | `/v2/exchange-rates`        | `09-exchange-1440x900.png`            | `09-exchange-tablet-1024x768.png`      | `09-exchange-390x844.png`           | 通过 |
| 10   | 选项设置 | `/v2/options`               | `10-options-1440x900.png`             | `10-options-tablet-1024x768.png`       | `10-options-390x844.png`            | 通过 |

汇率页出现的“失败”是历史采集记录状态，不是页面运行错误。

## 交互与主题证据

1. `11-mobile-navigation-open-390x844.png`：移动端侧边导航能正确展开并遮罩主内容。
2. `12-options-country-selected-390x844.png`：切换到“国家”后，类型标题、空状态和新增按钮同步更新。
3. `14-options-light-theme-1440x900.png`：浅色主题对比度、边框、状态色和层级正常。

## 本地修复

修改 `apps/admin/src/v2/styles/v2.css`：

- 在 `max-width: 900px` 下，将常用交互控件的最小高度或触控区域统一提升到 44px。
- 在 `max-width: 1100px` 下隐藏顶部栏的次要搜索、更新时间和账号说明，并收起主题文字，避免平板端拥挤。

## 验证

- `npm run check`
- `npm run check:v2-module-architecture`
- `git diff --check`
- `npm audit --omit=dev --audit-level=high`

全量检查覆盖格式、Lint、V2 UI/加载/表格/模块边界、类型检查、前端测试、API 测试、构建、Prisma 和生产依赖安全审计。

## 证据边界

- 截图来自当前线上版本，发生在本地 CSS 修复部署之前；线上要看到两项修复仍需发布当前分支。
- 浏览器安全策略阻止直接访问本地开发地址，因此本地修复以源码审查、全量构建和质量门禁验证；发布后应再做一次同视口截图回归。
- 审计未提交表单、未修改线上业务数据；多数列表为空，因此真实长文本、批量数据和极端金额仍需带数据回归。
- 生产依赖审计为 0；完整依赖审计仍有 Nest CLI 上游开发链的 4 个 high 告警，官方安全修复尚未提供，强制修复会降级到 Nest CLI 6，当前未执行破坏性降级。
