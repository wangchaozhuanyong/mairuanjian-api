# API 设计规范

## 1. 统一返回格式

成功：

```json
{
  "success": true,
  "data": {},
  "message": "ok",
  "timestamp": "2026-06-17T00:00:00.000Z"
}
```

失败：

```json
{
  "success": false,
  "errorCode": "APPLE_ACCOUNT_BALANCE_NOT_ENOUGH",
  "message": "Apple ID余额不足",
  "details": {},
  "timestamp": "2026-06-17T00:00:00.000Z"
}
```

## 2. 分页参数

列表接口统一支持：

```text
page
pageSize
keyword
sortBy
sortOrder
filters
```

响应：

```json
{
  "success": true,
  "data": {
    "items": [],
    "total": 100,
    "page": 1,
    "pageSize": 20
  },
  "message": "ok",
  "timestamp": "2026-06-17T00:00:00.000Z"
}
```

## 3. 通用接口分组

### 3.1 认证

```text
POST /api/auth/login
POST /api/auth/logout
GET  /api/auth/me
POST /api/auth/refresh
```

### 3.2 用户权限

```text
GET   /api/users
POST  /api/users
GET   /api/users/:id
PATCH /api/users/:id

GET   /api/roles
GET   /api/permissions
PUT   /api/roles/:id/permissions
```

### 3.3 操作日志

```text
GET /api/audit-logs
```

### 3.4 附件

```text
POST /api/attachments
GET  /api/attachments/:id
GET  /api/attachments/:id/download
```

上传字段：

```text
file
businessModule
objectType
objectId
purpose
remark
```

响应核心字段：

```json
{
  "id": "uuid",
  "originalName": "voucher.png",
  "storageKey": "generated-storage-key",
  "mimeType": "image/png",
  "sizeBytes": "1024",
  "businessModule": "apple",
  "objectType": "renewal_task",
  "objectId": "uuid",
  "purpose": "evidence",
  "remark": "续费凭证",
  "createdByUserId": "uuid",
  "createdAt": "2026-06-17T00:00:00.000Z"
}
```

说明：

- 列表和详情只返回附件元数据，不直接公开文件系统路径。
- 下载必须调用 `GET /api/attachments/:id/download`，需要 `attachment.download` 权限。
- 上传和下载动作都写入 `audit_logs`。

## 4. 公共模块接口

### 4.1 客户

```text
GET    /api/customers
POST   /api/customers
GET    /api/customers/:id
PATCH  /api/customers/:id
DELETE /api/customers/:id
GET    /api/customers/:id/orders
GET    /api/customers/:id/activations
GET    /api/customers/:id/tasks
```

### 4.2 来源平台

```text
GET    /api/source-platforms
POST   /api/source-platforms
GET    /api/source-platforms/:id
PATCH  /api/source-platforms/:id
GET    /api/source-platforms/:id/delivery-adapter
PATCH  /api/source-platforms/:id/delivery-adapter
DELETE /api/source-platforms/:id
```

### 4.3 发货模板

说明：`/api/message-templates` 现在只作为兑换码业务的发货模板接口使用，不再承载系统通知模板。服务端会强制发货模板为 `type=delivery`、`channel=customer_service`，通知模板统一走 `/api/notifications/templates`。

```text
GET    /api/message-templates
POST   /api/message-templates
PATCH  /api/message-templates/:id
DELETE /api/message-templates/:id
POST   /api/message-templates/:id/render
```

## 5. Apple ID 模块接口

### 5.1 Apple ID 账号

```text
GET    /api/apple/accounts
POST   /api/apple/accounts
POST   /api/apple/accounts/import
GET    /api/apple/accounts/:id
PATCH  /api/apple/accounts/:id
DELETE /api/apple/accounts/:id
POST   /api/apple/accounts/:id/lock
POST   /api/apple/accounts/:id/unlock
GET    /api/apple/accounts/:id/summary
GET    /api/apple/accounts/:id/activations
GET    /api/apple/accounts/:id/tasks
```

状态字段边界：

- `POST /api/apple/accounts` 和 `POST /api/apple/accounts/import` 未传状态时默认写 `unknown`；数据库层 `apple_accounts.status` 默认值也是 `unknown`，避免绕过 API 的插入把未检测账号直接放进正常库存；显式提交 `status=normal` 会被拒绝，不能把未经过官网检测的新录入账号直接写成正常库存。
- `PATCH /api/apple/accounts/:id` 允许把账号手动标记为 `need_verify`、`locked`、`password_error`、`risk` 或 `unknown`，用于保守拦截自动匹配。
- 已经处于异常状态的账号不能通过普通编辑直接改回 `normal`；恢复正常必须通过 `POST /api/apple/accounts/:accountId/status-checks` 或 Apple 官网 Worker 写入，并提交 `applePageEvidence` 官网页面证据。
- 历史库可运行 `npm run apple:normal-evidence-audit -- --strict` 只读扫描当前 `status=normal` 的 Apple ID 是否能追溯到状态检测或 Apple 官网 Worker 的 Apple 官网页面证据；脚本只输出脱敏账号和证据统计，不会修改数据。发布证据脚本 `npm run automation:evidence-status` / `npm run automation:evidence-status:strict` 也会把该历史 normal 审计作为 `apple_normal_status_history` 检查项，缺证据账号会让全自动证据门禁保持未通过。

### 5.2 敏感字段

```text
POST /api/apple/accounts/:id/reveal-password
POST /api/apple/accounts/:id/reveal-security
```

要求：

- 需要权限
- 需要写 audit log
- 返回前端后不缓存

### 5.3 余额

```text
GET  /api/apple/accounts/:id/balance-summary
GET  /api/apple/accounts/:id/topups
POST /api/apple/accounts/:id/topups
GET  /api/apple/accounts/:id/consumptions
POST /api/apple/accounts/:id/balance-adjustments
GET  /api/apple/accounts/:id/balance-adjustments
```

充值请求示例：

```json
{
  "faceValue": "100",
  "currency": "USD",
  "averageCost": "5.7",
  "costRmb": "570",
  "balanceBefore": "50",
  "balanceAfter": "150",
  "source": "supplier-a",
  "voucherRemark": "尾号1234",
  "remark": "100美元充值"
}
```

### 5.4 Apple ID 业务设置

```text
GET    /api/apple/services
GET    /api/apple/services/balance-price-rule
PATCH  /api/apple/services/balance-price-rule
POST   /api/apple/services
GET    /api/apple/services/:id
PATCH  /api/apple/services/:id
DELETE /api/apple/services/:id

GET    /api/apple/services/:id/platform-mappings
POST   /api/apple/services/:id/platform-mappings
PATCH  /api/apple/service-platform-mappings/:id
DELETE /api/apple/service-platform-mappings/:id
```

业务价格字段：

- `officialBasePrice` 表示官网公开套餐价格，由官方价格巡检或人工确认维护。
- `officialCostValue` 表示 Apple 余额实际开通/消耗金额，用于 Apple ID 匹配和成本估算。
- `appleBalancePriceRuleType` 支持 `inherit`、`percent`、`fixed_add`、`manual`。`inherit` 使用全局规则，`manual` 手动填写 `officialCostValue`。
- `PATCH /api/apple/services/balance-price-rule` 保存全局规则，第一版支持 `percent` 和 `fixed_add`，例如 `{ "ruleType": "percent", "ruleValue": "1.25" }`。
- 客户实际售价不在业务设置里维护，订单录入时填写客户实收金额。

### 5.5 Apple ID 自动匹配

```text
GET /api/apple/matching/available-accounts
```

参数：

```text
serviceId
customerId
startTime
expireTime
amountRequired
currency
keyword
showUnavailable
```

当前已实现：

- `serviceId` 必填。
- `amountRequired` 不传时使用业务 `officialCostValue`。
- `currency` 不传时使用业务币种。
- `showUnavailable=true` 时返回不可用账号及原因。
- 可用性判断覆盖账号状态、手动锁定、币种、允许地区、余额、按业务锁定、全局锁定。
- 只有 `status=normal` 的 Apple ID 才能被匹配为可用；`unknown`、`risk`、`locked`、`password_error` 不会自动派单，`need_verify` 只会返回需人工确认。

响应示例：

```json
{
  "items": [
    {
      "appleAccountId": "uuid",
      "accountMasked": "abc***@gmail.com",
      "region": "US",
      "currency": "USD",
      "balance": "38.00",
      "avgUnitCost": "5.600000",
      "status": "normal",
      "availability": "available",
      "reason": null
    },
    {
      "appleAccountId": "uuid",
      "accountMasked": "test***@gmail.com",
      "region": "US",
      "currency": "USD",
      "balance": "10.00",
      "avgUnitCost": "5.700000",
      "status": "normal",
      "availability": "unavailable",
      "reason": "余额不足，需要20 USD，当前10 USD"
    }
  ]
}
```

### 5.6 Apple ID 订单

```text
GET    /api/apple/orders
POST   /api/apple/orders
GET    /api/apple/orders/:id
```

创建订单时要：

- 校验客户
- 校验业务
- 校验 Apple ID 是否可用
- 校验余额
- 应用锁定规则
- 生成开通记录
- 生成 Apple ID 消费记录
- 扣减 Apple ID 余额和余额成本
- 保存客户实收币种、折人民币汇率和人民币金额快照
- 计算 `appleCostRmb` 和 `profitAmount`
- 生成 Apple ID 锁定记录
- 写 audit log

`POST /api/apple/orders` 金额补充字段：

```json
{
  "paidAmount": "20",
  "paidCurrency": "USD",
  "paidExchangeRateToRmb": "7.2"
}
```

- `paidCurrency` 支持 `CNY`、`MYR`、`USD`、`USDT`，不传默认为 `CNY`。
- `paidCurrency=CNY` 时汇率固定为 `1`。
- 非人民币订单必须传 `paidExchangeRateToRmb`，利润统一按人民币快照计算。

后续待实现：

- `PATCH /api/apple/orders/:id`
- `POST /api/apple/orders/:id/confirm`
- `POST /api/apple/orders/:id/cancel`
- 生成余额消费记录
- 生成锁定记录
- 计算利润
- 写 audit log

### 5.7 开通记录

```text
GET   /api/apple/activations
GET   /api/apple/activations/:id
PATCH /api/apple/activations/:id
POST  /api/apple/activations/:id/mark-expired
POST  /api/apple/activations/:id/mark-cancelled
```

当前已实现：

- `GET /api/apple/activations`
- `GET /api/apple/activations/:id`

列表查询参数：

```text
page
pageSize
keyword
status
customerId
appleAccountId
serviceId
sourcePlatformId
autoRenewStatus
renewalDecision
expireFrom
expireTo
```

返回字段包括客户、订单、Apple ID 脱敏账号、业务、开通/到期时间、到期天数、消耗金额、成本、利润、自动续费状态和续费决定。

后续待实现：

- `PATCH /api/apple/activations/:id`
- `POST /api/apple/activations/:id/mark-expired`
- `POST /api/apple/activations/:id/mark-cancelled`

### 5.8 续费任务

```text
GET   /api/apple/renewal-tasks
POST  /api/apple/renewal-tasks
GET   /api/apple/renewal-tasks/:id
PATCH /api/apple/renewal-tasks/:id
POST  /api/apple/renewal-tasks/:id/complete
POST  /api/apple/renewal-tasks/:id/cancel
POST  /api/apple/renewal-tasks/:id/postpone
POST  /api/apple/renewal-tasks/generate-due-tasks
```

当前已实现第一版续费任务中心，接口权限：

- 查看：`apple.renewal_task.view`
- 创建、更新、完成、取消、延期、生成：`apple.renewal_task.update`

列表查询参数：

| 参数             | 说明                                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| page/pageSize    | 分页                                                                                                                                                                            |
| keyword          | 搜索标题、动作、备注、客户、业务、订单号、Apple ID                                                                                                                              |
| status           | pending/processing/waiting_customer/waiting_payment/waiting_auto_renewal/completed/cancelled/failed/abnormal/postponed                                                          |
| taskType         | contact_customer/remind_customer_reply/confirm_payment/check_balance/topup_apple_balance/cancel_subscription/change_plan/wait_auto_renewal/check_renewal_result/handle_abnormal |
| priority         | low/medium/high/urgent                                                                                                                                                          |
| customerDecision | not_contacted/contacted_waiting_reply/confirmed_renewal/confirmed_no_renewal/change_plan/considering/paid/unpaid/cancelled/renewed_success/abnormal                             |
| customerId       | 客户 ID                                                                                                                                                                         |
| appleAccountId   | Apple ID ID                                                                                                                                                                     |
| serviceId        | Apple ID 业务 ID                                                                                                                                                                |
| activationId     | 开通记录 ID                                                                                                                                                                     |
| assignedToUserId | 负责人 ID                                                                                                                                                                       |
| dueFrom/dueTo    | 截止时间范围                                                                                                                                                                    |

`POST /api/apple/renewal-tasks/generate-due-tasks`

请求：

```json
{
  "daysAhead": 3,
  "now": "2026-07-07T00:00:00.000Z"
}
```

说明：

- 默认扫描未来 3 天内到期的 active 开通记录。
- 客户未确认时生成联系客户任务，临近到期可生成催回复和人工验证风险任务。
- 客户确认不续费时生成取消订阅任务。
- 客户确认续费或换套餐时生成收款确认、检查余额、待充值续费或等待自动续费、检查续费结果任务。
- 生成逻辑幂等：同一开通记录、同一任务类型、未完成状态下不会重复创建。
- `POST /api/apple/renewal-tasks/:id/complete` 是人工确认完成入口：请求体必须传 `confirmManualCompletion=true`，只表示操作员已经在线下或其他页面实际处理并填写结果，不会自动登录 Apple 官网、不会自动取消订阅，也不会自动验证扣费结果；审计日志写 `apple_renewal_task.manual_complete`、`completionSource=manual_operator_confirmation`、`confirmManualCompletion=true` 和 `externalRequestSent=false`。缺少确认标志时后端拒绝写完成。
- 通过 `PATCH /api/apple/renewal-tasks/:id` 把 `status` 从未完成状态改成 `completed` 时，也必须传 `confirmManualCompletion=true`，并会按人工确认完成处理；审计日志同样写 `apple_renewal_task.manual_complete`，并额外记录 `completionPath=status_update`，避免用普通编辑绕过人工确认边界。

返回：

```json
{
  "scannedActivations": 12,
  "createdCount": 8,
  "updatedCount": 4,
  "daysAhead": 3,
  "rangeEnd": "2026-07-10T00:00:00.000Z"
}
```

任务响应主要字段：

| 字段                 | 说明                                              |
| -------------------- | ------------------------------------------------- |
| id                   | 任务 ID                                           |
| taskType             | 任务类型                                          |
| title                | 任务标题                                          |
| status               | 任务状态                                          |
| priority             | 优先级                                            |
| customerDecision     | 客户续费决定                                      |
| customer             | 客户摘要                                          |
| appleAccount         | Apple ID 脱敏摘要                                 |
| service              | 业务摘要                                          |
| activation           | 开通记录摘要和 daysUntilExpire                    |
| order                | 订单摘要                                          |
| currentBalance       | 当前余额，Decimal 字符串                          |
| expectedChargeAmount | 预计扣费，Decimal 字符串                          |
| suggestedTopupAmount | 建议充值，Decimal 字符串                          |
| dueAt/remindAt       | 截止和提醒时间                                    |
| note/resultNote      | 任务备注和处理结果                                |
| evidenceAttachmentId | 凭证附件 ID，通过附件上传接口创建后关联到续费任务 |

### 5.9 Apple ID 操作计划

```text
GET  /api/apple/action-plans
POST /api/apple/action-plans/generate
GET  /api/apple/action-plans/:id
GET  /api/apple/action-plans/:id/items
POST /api/apple/action-plans/:id/complete
```

当前已实现第一版 Apple ID 操作计划，接口权限：

- 查看：`apple.action_plan.view`
- 生成、完成：`apple.action_plan.update`

说明：

- `POST /api/apple/action-plans/:id/complete` 是人工确认完成入口：请求体必须传 `confirmManualCompletion=true`，只把计划和待处理明细标记为操作员已人工核实处理，不代表系统自动登录 Apple 官网完成续费、取消订阅、充值或资料维护；审计日志写 `apple_action_plan.manual_complete`、`completionSource=manual_operator_confirmation`、`confirmManualCompletion=true` 和 `externalRequestSent=false`。缺少确认标志时后端拒绝写完成。

列表查询参数：

| 参数                    | 说明                                  |
| ----------------------- | ------------------------------------- |
| page/pageSize           | 分页                                  |
| keyword                 | 搜索 Apple ID、客户、业务、计划备注   |
| status                  | pending/processing/completed/abnormal |
| appleAccountId          | Apple ID ID                           |
| hasWrongChargeRisk      | true/false                            |
| planDateFrom/planDateTo | 计划日期范围                          |

`POST /api/apple/action-plans/generate`

请求：

```json
{
  "daysAhead": 7,
  "now": "2026-07-07T00:00:00.000Z"
}
```

说明：

- 默认扫描未来 7 天内到期的 active 开通记录。
- 按 `apple_account_id + plan_date` 幂等生成，每个 Apple ID 每天最多一个主计划。
- 重新生成会刷新主计划并重建明细项，不重复堆积历史明细。
- 明细动作类型：renew、cancel、change_plan、wait_customer。
- 建议充值 = max(0, 预计续费金额 - Apple ID 当前余额)。

误扣费风险判定：

- 客户确认不续费，且 autoRenewStatus 不是 disabled。
- 客户未确认，autoRenewStatus 为 enabled，且距离到期小于等于 1 天。

返回：

```json
{
  "scannedActivations": 12,
  "accountCount": 3,
  "createdCount": 2,
  "updatedCount": 1,
  "itemCount": 9,
  "daysAhead": 7,
  "planDate": "2026-07-07T00:00:00.000Z",
  "rangeEnd": "2026-07-14T00:00:00.000Z"
}
```

计划响应主要字段：

| 字段                  | 说明                         |
| --------------------- | ---------------------------- |
| appleAccount          | Apple ID 脱敏摘要            |
| currentBalance        | 当前余额，Decimal 字符串     |
| avgUnitCost           | 当前平均成本，Decimal 字符串 |
| activeServiceCount    | 当前账号开通中业务数         |
| renewServicesCount    | 需要续费或换套餐的业务数     |
| cancelServicesCount   | 需要取消订阅的业务数         |
| pendingCustomerCount  | 等待客户确认的业务数         |
| requiredRenewalAmount | 预计续费金额，Decimal 字符串 |
| suggestedTopupAmount  | 建议充值金额，Decimal 字符串 |
| hasWrongChargeRisk    | 是否存在误扣费风险           |
| items                 | 详情接口返回操作计划明细     |

### 5.10 Apple ID 自动化任务

```text
GET  /api/apple/automation-tasks
POST /api/apple/automation-tasks
POST /api/apple/automation-tasks/batch-status-check
POST /api/apple/automation-tasks/batches/balance-check
GET  /api/apple/automation-tasks/:id
GET  /api/apple/automation-tasks/:id/logs
GET  /api/apple/automation-tasks/:id/web-check-gateways
POST /api/apple/automation-tasks/:id/web-check-gateway-attempt
POST /api/apple/automation-tasks/:id/run-manual-review
POST /api/apple/automation-tasks/:id/cancel
POST /api/apple/automation-tasks/:id/retry
POST /api/apple/automation-tasks/:id/mark-manual
POST /api/apple/automation-tasks/:id/result
```

说明：

- `POST /batch-status-check` 批量生成 Apple 官网状态检查任务，按 `gatewayRegion` 或账号地区选择出口国家。
- 所有生产等效 smoke 输入都会先经过 `scripts/smoke-input-guard.mjs` 占位值检查；`replace_with_*`、`your-admin-api.example.com`、`example.com/.net/.org`、`.test`、`.invalid`、`placeholder` 等模板值会在启动浏览器、调用后台或请求外部平台前失败，不能用复制出来的示例文件冒充真实联调。
- Apple 官网状态任务级 smoke 可用 `npm run apple-status:task-smoke -- --input /secure/apple-status-task-smoke.json` 验证后台队列、Apple Web Worker 消费和数据库回写证据链；示例模板在 `scripts/fixtures/apple-status-task-smoke.example.json`。该命令会通过后台 API 创建一个真实 `check_status` 任务并轮询 `GET /api/apple/automation-tasks/:id`，只有 `resultPayload.source=apple_web_worker`、`workerStatus=success`、`workerConfigFingerprint`、匹配预期的 `resultStatus` 和 Apple 官方 `applePageEvidence` 同时存在才通过。它不会创建 Apple 账号、不会自己输入 Apple 密码、不会请求平台 API、不会提交代码或部署；通过后仍需从能读取生产库的环境运行 `npm run automation:evidence-status:strict`，才能把证据计入 full automation 门禁。
- Apple 余额任务级 smoke 可用 `npm run apple-balance:task-smoke -- --input /secure/apple-balance-task-smoke.json` 验证后台队列、Apple Balance Worker 消费和数据库回写证据链；示例模板在 `scripts/fixtures/apple-balance-task-smoke.example.json`。该命令会通过后台 API 创建一个真实 `check_balance` 批次任务并轮询任务详情，只有 `resultPayload.source=apple_balance_worker`、`workerStatus=success`、`workerConfigFingerprint`、非负 Decimal 余额和 Apple 官方 `applePageEvidence` 同时存在才通过；`system_snapshot`、转人工、人工回写缺证据、缺余额或缺当前 Worker 指纹都会失败。它会写后台任务、任务日志和审计记录，但不会创建 Apple 账号、不会自己输入 Apple 密码、不会请求平台 API、不会提交代码或部署；通过后仍需从能读取生产库的环境运行 `npm run automation:evidence-status:strict`，才能把证据计入 full automation 门禁。
- `POST /api/apple/automation-tasks/:id/result` 必须显式传 `status=success|failed|need_review`；缺少状态会被拒绝，后端不会把缺省状态当成成功，避免调用方漏字段时把任务伪造成已完成。
- `check_status` 不允许用系统当前状态占位成功；真实官网检测由默认开启的 Playwright Worker 消费队列并登录 Apple 官网判定，Worker 未就绪或出口节点不可用时必须等待 Worker 或转人工验证。`POST /api/apple/automation-tasks/:id/result` 回写 `check_status` 的 `resultStatus` 时必须带 `resultPayload.applePageEvidence`、检测时间和 Apple 官方页面 URL，否则后端拒绝写入状态检测记录，不能手工 JSON 伪造正常。只有任务结果状态为 `success` 或 `need_review` 时，`resultStatus` 才会同步写入 Apple ID 状态和状态检测记录；`failed` 结果即使夹带 `resultStatus=normal` 和页面证据，也只保存失败任务结果，不会把账号改回正常。独立的 `POST /api/apple/accounts/:accountId/status-checks` 手工状态检测入口同样必须提交 `applePageEvidence.pageUrl`、`checkedAt` 和页面摘要；缺证据或非 Apple 官方 URL 会被拒绝。
- `check_balance` 在配置 `APPLE_BALANCE_WORKER_COMMAND` 后会调用外部真实余额执行器，stdout 必须返回 `success` / `manual_required` / `failed`，且成功时必须在 `resultPayload.balance` 或 `resultPayload.realTimeBalance` 返回非负 Decimal 字符串，并提供 `resultPayload.applePageEvidence`、Apple 官方页面 URL、检测时间和页面摘要；只有执行器返回 `success`、余额有效且官网页面证据有效才写任务成功，成功结果会写入当前执行器配置指纹 `resultPayload.workerConfigFingerprint`。未配置该命令时只保留系统余额快照并转人工/待配置 Worker，`resultPayload.source = system_snapshot` 不代表已经登录 Apple 官网读取实时余额，也不会写成成功。生产启用前应执行 `npm run apple-balance:contract-check -- --strict`，该命令会验证执行器 stdin/stdout 协议，并在 success 时校验余额和 Apple 页面证据，但不代表 Apple 官网余额页面已经完成真实登录联调。
- 通过通用 `POST /api/apple/automation-tasks` 创建 `check_balance` 时，如果未配置 `APPLE_BALANCE_WORKER_COMMAND`，任务会直接写 `waiting_manual_verify`、`manualRequired=true`、`errorCode=apple_balance_worker_required`，不会先写成 `queued`；配置 Worker 后才进入队列。充值、取消订阅、修改手机号、修改密保和检查续费同理，未配置 `APPLE_ACTION_WORKER_COMMAND` 时创建阶段直接写 `waiting_manual_verify` 和 `apple_action_worker_required`，不会伪装成已排队自动执行。
- `gift-card-balance-check` 的礼品卡余额查询执行器同样必须在成功行返回非负余额和 `applePageEvidence`。后端只接受 Apple 官方页面 URL、有效查询时间和页面摘要；执行器返回 `success` 但缺余额、缺页面证据或 URL 不是 Apple 官方域名时，该行会写为 `failed`，不会显示礼品卡余额查询成功。
- 礼品卡余额查询批次只有全部结果行都是 `success` 时才返回 `completed`；只要执行器失败、缺余额、缺 Apple 页面证据或行状态为 `failed`，批次会返回 `failed` 或待人工处理，后台不会弹“已完成”。读取历史 `system_parameters` 批次记录时也会按行状态重新校正，旧数据里曾被误存为 `completed` 的失败批次会显示为 `failed`。
- `run-manual-review` 会处理余额快照；对 `check_status` 不会写入 `normal` 或创建状态检测记录。
- 配置 `APPLE_ACTION_WORKER_COMMAND` 后，充值、取消订阅、修改手机号、修改密保、检查续费会真实调用外部动作执行器；只有执行器返回 `success` 且 `resultPayload.applePageEvidence` 包含任务类型、Apple 官方页面 URL、完成时间和页面动作摘要时才写任务成功，成功结果会写入当前执行器配置指纹 `resultPayload.workerConfigFingerprint`，返回 `manual_required` 会转人工，失败、超时、返回无效 JSON 或缺少官网页面证据不会伪造成功。未配置该命令时仍返回 `waiting_manual_verify`。生产启用前应执行 `npm run apple-action:contract-check -- --strict`，该命令会分别向 5 类高风险动作发送 `contractCheck=true` 合成任务，校验外部执行器 stdin/stdout 协议，并在 success 时校验 Apple 官方页面证据的 `actionType` 必须等于当前任务类型；合同检查不代表 Apple 页面动作已经逐项验收。
- Apple 动作任务级 smoke 可用 `npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json` 验证后台队列、Apple Action Worker 消费和数据库回写证据链；示例模板在 `scripts/fixtures/apple-action-task-smoke.example.json`。该命令会通过后台 API 创建真实 `topup`、`cancel_subscription`、`change_phone`、`change_security` 或 `check_renewal` 任务并轮询任务详情，只有 `resultPayload.source=apple_action_worker`、`workerStatus=success`、`workerConfigFingerprint`、匹配任务类型的 `applePageEvidence.actionType` 和 Apple 官方页面证据同时存在才通过；转人工、缺指纹、缺页面证据、`actionType` 不匹配或 Worker 未消费都会失败。`topup`、`cancel_subscription`、`change_phone`、`change_security` 会改变一次性测试账号，输入文件必须显式设置 `allowDestructiveActions=true` 才允许创建这些任务；脚本还会在创建任务前要求 `APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true`、对应 `APPLE_ACTION_WORKER_*_RECIPE_JSON` 配方有效，并且本次 `inputPayloads.<taskType>` 带 `confirmTopupAutomation` / `confirmCancelSubscriptionAutomation` / `confirmChangePhoneAutomation` / `confirmChangeSecurityAutomation=true`，缺任一条件都会在写后台任务前失败，不能用“已创建队列任务”冒充真实动作可用。默认示例只跑 `check_renewal`，通过后只代表所选任务通过。脚本会输出本次覆盖了几类动作；要把 T1702 / full automation 动作证据视为完整，必须让 `taskTypes` 覆盖 5 类动作并设置 `requireFullCoverage=true`，否则不能用单个 `check_renewal` smoke 冒充 5/5 动作生产可用。该 smoke 会写后台任务、任务日志和审计记录，但不会创建 Apple 账号、不会自己输入 Apple 密码、不会请求平台 API、不会提交代码或部署；通过后仍需从能读取生产库的环境运行 `npm run automation:evidence-status:strict`，才能把证据计入 full automation 门禁。
- `inputPayloadEncrypted` 仅服务端加密保存，不在列表和详情接口返回明文。
- `resultPayload` 用于记录自动化或人工回写结果。
- `GET /web-check-gateways` 返回 Apple 官网检查任务的出口国家、节点候选、是否有加密节点配置，不返回代理密码、订阅 token 或原始节点串。
- `POST /web-check-gateway-attempt` 用于 Worker 回写出口 IP 国家检测和节点尝试结果；日志只记录节点 ID、期望国家、检测国家、是否提供 IP、失败原因，不保存出口 IP 原文。
- `official_price_check` 是系统级任务，可以不绑定 Apple ID。它只负责官方价格巡检，不处理账号余额或订阅操作。

### 5.11 Apple ID 官方价格巡检

```text
GET    /api/apple/official-prices/sources
POST   /api/apple/official-prices/sources
PATCH  /api/apple/official-prices/sources/:id
DELETE /api/apple/official-prices/sources/:id
POST   /api/apple/official-prices/sources/:id/check
GET    /api/apple/official-prices/snapshots
GET    /api/apple/official-prices/reviews
POST   /api/apple/official-prices/reviews/:id/approve
POST   /api/apple/official-prices/reviews/:id/ignore
```

说明：

- 官方价格巡检只属于 Apple ID 业务，不服务兑换码业务。
- 来源使用 `provider` 区分 `chatgpt`、`gemini`、`claude` 或自定义平台。
- `official_price` 是官网公开价；`apple_balance_price` 是按当前全局/单项规则预估出的 Apple 余额开通价。
- 采集结果先进入 `apple_price_change_reviews` 待确认，不会直接改业务价格。
- 确认后才同步 `apple_services.official_base_price`、币种和周期，并通过业务规则重算 `official_cost_value`；新套餐会创建为暂停状态。
- `manual` 来源需要人工录入本次价格；`webpage` / `api` 来源会尝试访问 `sourceUrl` 并解析 JSON、结构化网页数据、页面币种价格或浏览器渲染后的官方价格。
- 内置 provider 目录只用于生成采集来源、套餐别名和人工核对参考；页面/API/渲染结果没有真实解析到价格时，不能用目录价生成快照、不能写 `success`、不能自动同步业务价格。
- 页面需要登录、被官方屏蔽、或没有识别到稳定价格时，巡检任务会转人工确认，避免误采集污染业务数据。

### 5.12 Apple ID 报表

```text
GET /api/apple/reports/accounts
GET /api/apple/reports/balances
GET /api/apple/reports/topups
GET /api/apple/reports/consumptions
GET /api/apple/reports/activations
GET /api/apple/reports/expiring
GET /api/apple/reports/renewal-pending
GET /api/apple/reports/cancel-pending
GET /api/apple/reports/waiting-auto-renewal
GET /api/apple/reports/profit
GET /api/apple/reports/abnormal
```

## 6. 兑换码模块接口

### 6.1 兑换码业务

```text
GET    /api/codes/services
POST   /api/codes/services
GET    /api/codes/services/:id
PATCH  /api/codes/services/:id
DELETE /api/codes/services/:id
```

说明：

- 当前真实可用发货模式是 `auto`、`semi_auto` 和 `manual`，但 `auto` 不是普通展示枚举：新建兑换码业务不能直接保存 `auto`；已有业务切换 `auto` 前，必须先有启用的平台映射、映射平台已配置真实外部发货 Adapter，且当前 Adapter endpoint 不是无效 URL 或 `example.com` / `example.net` / `example.org` 示例占位 URL，并且每个映射平台都有当前 Adapter 配置时间之后的 `code_delivery_external` 成功日志作为联调证据；该日志必须来自真实外部 HTTP 请求，包含 `endpointConfigured=true`、`requestBlockedBeforeHttp=false` 和 2xx `httpStatus`。
- `PATCH /api/source-platforms/:id/delivery-adapter` 可保存兑换码外部发货 Adapter：`endpointUrl`、`authMode`、加密保存的 `accessToken`、`retryMaxAttempts`、`retryDelayMs` 和 `rateLimitMaxPerMinute`。重试只针对网络错误、超时、HTTP 408/429/5xx；平台明确失败、HTTP 200 但缺少成功证据、失败码或未知回执不会重试成成功。`rateLimitMaxPerMinute=0` 表示不限流；大于 0 时，后端会在数据库事务里通过 advisory lock 维护 `system_parameters` 里的最近 60 秒预占用计数，超过限制会在解密完整兑换码和发起 HTTP 前拦截。
- `deliveryMode = auto` 表示锁码成功后自动调用来源平台真实外部发货 Adapter；没有真实平台发货接口、当前 Adapter 仍是示例占位 URL、URL 无效，或没有当前 Adapter 真实 HTTP 2xx 成功回执证据时，后端会拒绝把兑换码业务切换为 `auto`，应继续使用 `semi_auto` 或 `manual`。

### 6.2 平台商品映射

```text
GET    /api/codes/platform-mappings
POST   /api/codes/platform-mappings
PATCH  /api/codes/platform-mappings/:id
DELETE /api/codes/platform-mappings/:id
```

### 6.3 批量导入

```text
POST /api/codes/batches/import
GET  /api/codes/batches
GET  /api/codes/batches/:id
GET  /api/codes/batches/:id/errors
```

### 6.4 库存

```text
GET  /api/codes/inventory
GET  /api/codes/inventory/:id
POST /api/codes/inventory/:id/reveal
POST /api/codes/inventory/:id/void
```

查看完整兑换码需要权限并写 audit log。请求可选传入 `approvalId`；只有审批单已批准、未过期，并且申请人、模块、字段、对象类型和对象 ID 匹配时，敏感访问日志才记录为已审批。未传审批单仍会按权限和原因记录查看，但 `approved=false`。

### 6.5 平台订单

```text
GET  /api/codes/orders
POST /api/codes/orders/manual
GET  /api/codes/orders/:id
POST /api/codes/orders/:id/match-code
POST /api/codes/orders/:id/deliver
POST /api/codes/orders/:id/deliver-external
POST /api/codes/orders/:id/mark-manual
```

说明：

- `match-code` 负责匹配并锁定库存。
- `deliver` 是人工确认发货：请求体必须传 `confirmManualDelivery=true`，表示操作员确认发货内容已经线下发送给买家或电子凭证渠道已实际发出；该接口不会请求外部平台，审计日志会写 `completionSource=manual_operator_confirmation` 和 `externalRequestSent=false`。缺少确认标志时后端拒绝写已发货；真实外部平台发货必须走 `deliver-external`。
- `deliver-external` 是真实外部平台发货：系统读取来源平台发货 Adapter 配置，先执行示例 URL 和平台限流检查，再真实 HTTP POST 到外部接口；示例 URL 或限流命中都会在解密完整兑换码和发起请求前拦截；只有 HTTP 成功且平台回执带明确业务成功证据后才写已发货，失败/超时会写失败状态和平台接口日志；如果平台回执同时出现 `success=false`、`ok=false` 或 `status/result/deliveryStatus=failed/error/rejected` 这类明确失败信号，即使 `code=0/200` 也会按失败处理；平台日志会写入真实 `requestCount`、`retryMaxAttempts`、`retryDelayMs`、`rateLimitMaxPerMinute` 和 `requestAttempts` 摘要。
- `deliveryMode = auto` 会在 `match-code` 锁码成功后立即调用真实外部平台发货 Adapter；只有外部平台返回明确成功回执后才确认发货，标准成功证据包括 `success:true`、`ok:true`、`status/deliveryStatus/result=success|ok|completed|delivered` 或 `code=0/200/ok/success`。HTTP 200 但空 JSON、纯文本、未知结构或缺少成功字段都会写失败状态和通知，不会伪造已发货。

### 6.6 发货记录

```text
GET /api/codes/deliveries
GET /api/codes/deliveries/:id
```

### 6.7 售后补发

```text
GET  /api/codes/after-sales
POST /api/codes/after-sales
POST /api/codes/after-sales/:id/reissue
POST /api/codes/after-sales/:id/deliver-external
POST /api/codes/after-sales/:id/complete
```

- `reissue` 是半自动补发准备步骤：系统选择同业务、同面值未售兑换码，生成补发内容，保存新码和损耗成本，并写入 `code_delivery_logs.deliveryStatus=pending`；它不会调用外部平台，也不代表补发内容已经发给客户。
- `deliver-external` 是真实外部平台补发：只处理已经 `reissue` 且仍是 `pending` 的售后单，会读取来源平台发货 Adapter 配置并真实 HTTP POST 补发兑换码；示例 URL 或平台限流会在解密完整兑换码和发起请求前被拦截；只有 HTTP 成功且平台回执带明确业务成功证据后，才把售后单写为 `completed`，并把对应补发发货日志从 `pending/failed` 更新为 `success`。接口失败、超时、空 JSON、纯文本、未知结构、限流或缺少成功字段时只写失败发货日志和 `platform_sync_logs.syncType=code_after_sale_reissue_external`，不会把售后单伪造成已完成。
- `complete` 是人工确认完成步骤：请求体必须传 `confirmManualDelivery=true`，表示操作员已经确认补发内容实际发给客户或电子凭证渠道已完成；该接口不会请求外部平台，审计日志会写 `completionSource=manual_operator_confirmation` 和 `externalRequestSent=false`。缺少确认标志时后端拒绝写完成；确认后才把售后单写为 `completed`，并把对应待确认补发发货日志从 `pending` 更新为 `success`。

### 6.8 报表

```text
GET /api/codes/reports/inventory
GET /api/codes/reports/batches
GET /api/codes/reports/delivery-failed
GET /api/codes/reports/after-sales
GET /api/codes/reports/profit
GET /api/codes/reports/platform-profit
```

## 7. 兑换码交付边界

兑换码交付以库存锁定、订单发货、外部平台真实发货、发货异常和售后补发为核心。当前已支持人工点击触发订单外部平台发货 Adapter，也支持售后补发外部平台 Adapter；示例发货 URL 只允许作为配置草稿，执行时会被拒绝；不保留外部交易平台自动同步、自动退款或平台轮询接口。

## 8. 错误码建议

### Apple ID

- APPLE_ACCOUNT_NOT_FOUND
- APPLE_ACCOUNT_LOCKED
- APPLE_ACCOUNT_STATUS_NOT_NORMAL
- APPLE_ACCOUNT_REGION_NOT_MATCH
- APPLE_ACCOUNT_CURRENCY_NOT_MATCH
- APPLE_ACCOUNT_BALANCE_NOT_ENOUGH
- APPLE_ACCOUNT_LOCK_RULE_CONFLICT
- APPLE_BALANCE_SUMMARY_NOT_FOUND
- APPLE_AVG_COST_CALCULATION_ERROR

### 续费任务

- RENEWAL_TASK_NOT_FOUND
- RENEWAL_TASK_STATUS_INVALID
- ACTION_PLAN_NOT_FOUND
- ACTION_PLAN_HAS_UNFINISHED_ITEMS

### 兑换码

- REDEEM_CODE_NOT_FOUND
- REDEEM_CODE_DUPLICATED
- REDEEM_CODE_NOT_ENOUGH
- REDEEM_CODE_ALREADY_DELIVERED
- CODE_ORDER_ALREADY_DELIVERED
- CODE_ORDER_NOT_PAID
- CODE_ORDER_REFUNDING
- CODE_DELIVERY_FAILED

### 权限

- AUTH_INVALID_TOKEN
- AUTH_NO_PERMISSION
- SENSITIVE_FIELD_PERMISSION_DENIED

## 9. Apple ID 充值礼品卡代码接口补充

Apple ID 充值接口需要支持礼品卡代码字段。

### 9.1 创建充值记录

```text
POST /api/apple/accounts/:id/topups
```

请求体补充字段：

```json
{
  "giftCardCode": "完整礼品卡代码，可选"
}
```

规则：

- 后端计算 `gift_card_code_hash`。
- 后端检测重复。
- 完整礼品卡代码加密保存。
- 默认响应只返回 `giftCardCodeTail`。
- 不返回完整礼品卡代码。

### 9.2 查看完整礼品卡代码

```text
POST /api/apple/topups/:id/reveal-gift-card-code
```

请求体：

```json
{
  "reason": "售后核对充值代码"
}
```

响应：

```json
{
  "topupId": "uuid",
  "appleAccountId": "uuid",
  "giftCardCode": "完整礼品卡代码",
  "giftCardCodeTail": "1234",
  "revealedAt": "2026-06-17T00:00:00.000Z"
}
```

要求：

- 需要 `apple.topup.gift_code.view_full` 权限。
- 必须写审计日志。
- 请求必须填写查看原因。
- 可选传入 `approvalId`；只有审批单已批准、未过期，并且申请人、模块、字段、对象类型和对象 ID 匹配时，敏感访问日志才记录为已审批。
- 审计日志 action 为 `apple_topup.gift_card_code.reveal`。
- 审计日志只记录字段名、尾号、原因、充值记录 ID，不记录完整代码和 hash。
- 返回结果不得缓存。
- 该接口只读取 Apple ID 充值记录 `apple_balance_topups`，不得读取或消耗兑换码库存。

错误码：

- APPLE_TOPUP_GIFT_CODE_DUPLICATED
- APPLE_TOPUP_GIFT_CODE_NOT_FOUND
- APPLE_TOPUP_GIFT_CODE_PERMISSION_DENIED

## 10. 通知设置接口

### 10.1 通知总览

```text
GET /api/notifications/overview
GET /api/notifications
GET /api/notifications/:id
PATCH /api/notifications/:id/read
PATCH /api/notifications/read-all
POST /api/notifications/system
```

### 10.2 通知规则

```text
GET    /api/notifications/rules
POST   /api/notifications/rules
GET    /api/notifications/rules/:id
PATCH  /api/notifications/rules/:id
DELETE /api/notifications/rules/:id
PATCH  /api/notifications/rules/:id/enable
PATCH  /api/notifications/rules/:id/disable
```

### 10.3 通知模板

```text
GET    /api/notifications/templates
POST   /api/notifications/templates
GET    /api/notifications/templates/:id
PATCH  /api/notifications/templates/:id
DELETE /api/notifications/templates/:id
POST   /api/notifications/templates/:id/render
```

### 10.4 通知日志

```text
GET /api/notifications/logs
GET /api/notifications/logs/:id
POST /api/notifications/logs/:id/retry
```

说明：

- Telegram 日志重试会真实调用 Telegram API，只有 API 返回成功才把日志改为 `sent`。
- 站内通知日志没有外部发送器，重试只表示把站内通知记录恢复为 `sent`，审计日志会写 `externalSenderInvoked=false`；页面显示为“恢复站内”，不代表重新触发 Telegram 或其他外部通道。

### 10.5 Telegram 配置和测试

```text
GET    /api/notifications/telegram
POST   /api/notifications/telegram
PATCH  /api/notifications/telegram/:id
DELETE /api/notifications/telegram/:id
POST   /api/notifications/telegram/test
```

### 10.6 内部通知事件触发

业务模块通过后端内部服务方法 `NotificationsService.triggerEvent` 触发通知事件，不对外开放公网 API。

当前已接入的第一批触发源：

- Apple ID 续费任务生成：到期前 3 天、到期仍未处理、余额不足、余额足够但不续费未取消、确认续费待收款。
- Apple ID 状态检测：非 normal 状态触发状态异常通知。
- 兑换码导入：重复导入、导入失败、低库存、缺货。
- 兑换码发货：锁码库存不足、锁码后低库存、自动外部发货失败转人工。
- 平台接口：Telegram、文件存储、自动化服务等通用连接异常。
- 系统安全：登录失败事件。

说明：

- 默认 seed 会创建通知渠道、通知规则和站内通知模板。
- 默认规则仅启用站内通知；Telegram 需要在通知规则中开启渠道，并配置启用状态的 Telegram Bot。
- 平台授权即将过期/已失效由平台接口状态页基于 `authorizationStatus` 和可选 `tokenExpiresAt` 触发；真实 OAuth 接入后替换 Token 来源。
- 数据库异常、队列积压、磁盘不足等事件已由运维监控健康快照触发。
- 备份失败事件已由数据中心备份任务状态流转触发 `ops.backup.failed`。

## 11. 安全中心接口

```text
GET /api/security/overview
GET /api/security/login-logs
GET /api/security/active-sessions
DELETE /api/security/active-sessions/:id
GET /api/security/mfa-settings
PATCH /api/security/mfa-settings
GET /api/security/mfa/me
POST /api/security/mfa/me/setup
POST /api/security/mfa/me/enable
POST /api/security/mfa/me/recovery-codes
POST /api/security/mfa/me/disable
POST /api/security/mfa/users/:userId/reset
GET /api/security/ip-whitelists
POST /api/security/ip-whitelists
PATCH /api/security/ip-whitelists/:id
DELETE /api/security/ip-whitelists/:id
GET /api/security/password-policy
PATCH /api/security/password-policy
GET /api/security/sensitive-access-logs
GET /api/security/sensitive-access-approvals
POST /api/security/sensitive-access-approvals
PATCH /api/security/sensitive-access-approvals/:id/approve
PATCH /api/security/sensitive-access-approvals/:id/reject
GET /api/security/abnormal-logins
GET /api/security/sensitive-operations
```

登录风险识别规则：

- 单次登录失败只写入 `login_logs`，不直接触发连续失败通知，避免通知刷屏。
- 同一账号或同一 IP 在 15 分钟内累计 5 次 `failed` / `blocked` 登录记录时，本次登录日志写入 `abnormal = true`，并触发通知事件 `security.login.failed_many`。
- 外部设备指纹、异地登录或人工风控传入 `abnormal = true` 时，写入异常登录日志并触发通知事件 `security.login.abnormal`。
- `GET /api/security/abnormal-logins` 只返回 `abnormal = true` 的登录日志，用于安全中心异常登录列表。

MFA 规则：

- `POST /api/security/mfa/me/setup` 生成当前用户的 TOTP 密钥和 `otpauthUrl`，密钥使用字段加密服务保存。
- `POST /api/security/mfa/me/enable` 使用动态验证码启用 MFA，并一次性返回恢复码；恢复码只保存 hash。
- `POST /api/security/mfa/me/recovery-codes` 使用动态验证码或恢复码重新生成恢复码，旧恢复码立即失效。
- `POST /api/security/mfa/me/disable` 使用动态验证码或恢复码停用当前用户 MFA。
- `POST /api/security/mfa/users/:userId/reset` 需要 `security.mfa.manage` 权限，用于管理员重置指定用户 MFA。
- 登录接口 `POST /api/auth/login` 支持可选字段 `mfaCode`；已绑定 MFA 的账号必须提供动态验证码或恢复码，否则拒绝签发 JWT 并写入 blocked 登录日志。

## 12. 数据中心接口

```text
GET /api/data/overview
GET /api/data/backup-jobs
POST /api/data/backup-jobs
PATCH /api/data/backup-jobs/:id/status
POST /api/data/backup-jobs/:id/execute
GET /api/data/restore-jobs
POST /api/data/restore-jobs
PATCH /api/data/restore-jobs/:id/status
POST /api/data/restore-jobs/:id/execute
GET /api/data/import-jobs
POST /api/data/import-jobs
PATCH /api/data/import-jobs/:id/status
POST /api/data/import-jobs/:id/execute
GET /api/data/import-jobs/:id/error-report
GET /api/data/export-jobs
POST /api/data/export-jobs
PATCH /api/data/export-jobs/:id/status
POST /api/data/export-jobs/:id/execute
GET /api/data/export-jobs/:id/download
GET /api/data/recycle-bin
POST /api/data/recycle-bin/:id/restore
DELETE /api/data/recycle-bin/:id
GET /api/data/cleanup-jobs
POST /api/data/cleanup-jobs
GET /api/data/cleanup-jobs/:id/preview
POST /api/data/cleanup-jobs/:id/execute
PATCH /api/data/cleanup-jobs/:id/status
GET /api/data/duplicate-merge-jobs
POST /api/data/duplicate-merge-jobs
POST /api/data/duplicate-merge-jobs/:id/execute
PATCH /api/data/duplicate-merge-jobs/:id/status
GET /api/data/dictionaries
POST /api/data/dictionaries
PATCH /api/data/dictionaries/:id
GET /api/data/system-parameters
PATCH /api/data/system-parameters/:key
```

说明：第一版数据中心接口处理任务记录、状态流转、数据库备份脚本执行、恢复到临时库演练、数据导入/导出文件生成、下载有效期、回收站恢复、回收站已恢复记录清理、过期登录会话清理、已读通知日志清理、过期导入文件清理、过期导出文件清理、客户重复合并、字典和系统参数。更多数据清理执行器仍将在队列/运维阶段接入，未接入真实执行器的清理/合并模块不允许创建成任务台账。

真实执行边界：

- 备份、恢复演练、导入、导出、回收站已恢复台账清理、过期登录会话清理、旧定时任务日志清理、已读通知日志清理、旧平台接口日志清理、旧错误日志清理、过期导入文件清理、过期导出文件清理和客户重复合并只有 `POST .../:id/execute` 会跑真实执行器。
- `POST /api/data/*-jobs` 新建任务只能创建 `pending` 状态；直接传 `success`、`failed`、`running` 或 `cancelled` 会被拒绝，不能通过新建任务伪造执行结果。
- `PATCH .../:id/status` 只允许人工标记运行或失败，禁止人工把任务直接标记为 `success`；成功状态只能由真实执行器写入。
- `POST /api/data/recycle-bin/:id/restore` 会在事务内恢复支持的软删除业务对象，成功后再写入回收站 `restoredAt`；当前支持 `customer`、`source_platform`、`apple_account`、`apple_account_source_channel`、`apple_service`、`apple_official_price_source`、`code_service`、`message_template`、`notification_rule`、`notification_template`、`telegram_config`。不支持的对象类型、缺少 `objectId`、业务对象不存在或业务对象并未删除时会失败，不会伪造恢复成功。
- `GET /api/data/cleanup-jobs/:id/preview` 是只读影响预览，当前支持 `recycle_bin`、`active_sessions`、`cron_job_logs`、`notification_logs`、`platform_sync_logs`、`error_logs`、`data_import_files`、`data_exports` 八类模块，会按同一安全范围执行 `count` 并返回 `estimatedAffectedCount`，不会更新任务状态、不会删除任何记录或文件。其他清理模块没有真实预览器时会拒绝预览。
- `POST /api/data/cleanup-jobs` 当前只允许创建八类有真实预览/执行器的清理任务：`recycle_bin`、`active_sessions`、`cron_job_logs`、`notification_logs`、`platform_sync_logs`、`error_logs`、`data_import_files`、`data_exports`；其他清理模块会在创建阶段拒绝，不能作为“清理任务台账”伪装存在。
- `POST /api/data/cleanup-jobs/:id/execute` 当前支持八类真实清理：`module = recycle_bin` 只会删除已经恢复过的回收站台账记录，未恢复记录和客户、订单、Apple ID 等业务表数据不会被批量删除；`module = active_sessions` 只会删除 `expiresAt < now()` 的过期登录会话，不会删除未过期会话、用户账号或业务数据；`module = cron_job_logs` 只会删除 `createdAt` 早于保留期的定时任务日志，默认保留 365 天，`cleanupScope.oldOnly=false` 或 `retentionDays < 180` 会被拒绝，不会删除任务配置、当前任务状态或业务数据；`module = notification_logs` 只会删除已读且 `readAt` 早于保留期的通知日志，默认保留 180 天，`cleanupScope.readOnly=false` 或 `retentionDays < 30` 会被拒绝；`module = platform_sync_logs` 只会删除 `createdAt` 早于保留期的平台接口日志，默认保留 365 天，`cleanupScope.oldOnly=false` 或 `retentionDays < 180` 会被拒绝，不会删除平台授权配置、接口模板、当前联调配置或业务数据；`module = error_logs` 只会删除 `occurredAt` 早于保留期的系统错误日志，默认保留 365 天，`cleanupScope.oldOnly=false` 或 `retentionDays < 180` 会被拒绝，不会删除运维配置、当前告警或业务数据；`module = data_import_files` 只会删除已结束且早于保留期的通用数据导入源文件和错误报告，默认保留 30 天，并把对应导入任务的文件字段置空，导入成功结果和业务数据不会被删除；`module = data_exports` 只会删除 `downloadExpiresAt < now()` 且已成功生成的过期导出文件，并把对应导出任务改为不可下载，未过期导出文件和业务数据不会被删除。
- `POST /api/data/duplicate-merge-jobs` 当前只允许创建客户重复合并任务，必须提交主客户 ID 和至少一个重复客户 ID；其他模块会在创建阶段拒绝，不能作为“重复合并任务台账”伪装存在。
- `POST /api/data/duplicate-merge-jobs/:id/execute` 当前只支持 `module = customers` 或 `customer`：会在事务内把重复客户关联的 Apple 订单、开通记录、售出 Apple ID、续费任务、Apple ID 操作计划项和自动化任务迁移到主客户，然后软删除重复客户；主客户姓名、电话、标签、备注等主档字段不自动覆盖。

数据备份/恢复说明：

- `POST /api/data/backup-jobs/:id/execute` 会调用 `scripts/backup-postgres.sh` 执行 PostgreSQL 备份，仅支持 `jobType = database`。
- 备份文件默认写入 `DATA_BACKUP_DIR`，默认值本地为 `backups/postgres/local`，生产建议配置为 `backups/postgres` 或挂载的持久化目录。
- 备份成功后写入 `storagePath`、`fileSize`、`finishedAt`，并写 `data.backup.execute.success` 审计日志；失败时写 `data.backup.execute.failed` 并触发备份失败通知。
- `POST /api/data/restore-jobs/:id/execute` 第一版执行“恢复演练”：调用 `scripts/verify-postgres-restore.sh` 将备份恢复到临时数据库验证，不覆盖当前业务库。
- 恢复演练必须提交确认文本 `CONFIRM_RESTORE_DRILL {restoreJobId前8位}`，确认文本不匹配时拒绝执行。
- 恢复演练任务必须关联存在 `storagePath` 的备份任务，且备份文件必须位于 `DATA_BACKUP_DIR` 目录内，禁止读取任意系统路径。
- `DATA_JOB_COMMAND_TIMEOUT_MS` 控制备份/恢复脚本超时时间，默认 600000 毫秒。

数据导入说明：

- `POST /api/data/import-jobs/:id/execute` 会执行真实 CSV 导入任务，读取 `DATA_IMPORT_DIR` 目录内的文件名，不允许读取任意系统路径。
- 第一版支持导入模块：`customers`、`source_platforms`。
- 单次导入最多 5000 行，CSV 第一行必须是表头。
- 客户导入最少需要 `name`；可选字段包括 `phone`、`wechat`、`sourcePlatformId`、`sourcePlatformName`、`tags`、`status`、`remark`。
- 来源平台导入最少需要 `name`；可选字段包括 `feeRate`、`feeFixed`、`status`、`remark`。
- 部分成功、部分失败时任务状态为 `success`，并保留 `failedCount` 和错误报告；全部失败时任务状态为 `failed`。
- `GET /api/data/import-jobs/:id/error-report` 返回 CSV 错误报告文件流，并写 `data.import.error_report.download` 审计日志。
- 导入错误报告默认保存到 `DATA_IMPORT_ERROR_DIR`，默认值为 `uploads/data-import-errors`。

数据导出说明：

- `POST /api/data/export-jobs/:id/execute` 会执行真实导出任务，生成 CSV 文件，任务成功后写入 `filePath` 和 24 小时 `downloadExpiresAt`。
- 第一版支持导出模块：`customers`、`source_platforms`、`apple_accounts`、`apple_orders`、`redeem_codes`、`code_orders`。
- 单次导出最多 5000 行，超大范围后续接队列和分片导出。
- 导出文件默认保存到 `DATA_EXPORT_DIR`，默认值为 `uploads/data-exports`，生产 Docker Compose 已持久化 `uploads` 卷。
- `GET /api/data/export-jobs/:id/download` 返回 CSV 文件流，不再返回统一 JSON；下载会写 `data.export.download` 审计日志。
- Apple ID、手机号、兑换码等敏感字段只导出脱敏值或尾号，不导出密码、完整兑换码、完整礼品卡代码、完整手机号等敏感原文。
- 创建、执行或下载 `containsSensitive=true` 的导出任务前，后端都会检查 `feature_flags.sensitive_export`；该开关缺失、被删除或未启用时会拒绝含敏感字段的导出和下载。数据中心前端也会读取有效开关快照，关闭时禁用“包含敏感字段”开关。

## 13. 运维监控接口

```text
GET /api/ops/overview
GET /api/ops/api-status
GET /api/ops/database-status
GET /api/ops/redis-status
GET /api/ops/queue-status
GET /api/ops/cron-jobs
GET /api/ops/platform-sync-status
GET /api/ops/automation-workers
GET /api/ops/file-storage-status
GET /api/ops/disk-space
GET /api/ops/error-logs
POST /api/ops/error-logs
GET /api/ops/health-snapshots
POST /api/ops/health-snapshots
GET /api/ops/apple-web-gateways
GET /api/ops/apple-web-runtime
GET /api/ops/apple-action-runtime
GET /api/ops/apple-balance-runtime
POST /api/ops/automation/full-readiness/run
POST /api/ops/automation/smoke-inputs/init
POST /api/ops/automation/smoke-inputs/plan
POST /api/ops/automation/smoke-inputs/check
POST /api/ops/apple-web-gateways/subscription
POST /api/ops/apple-web-gateways/sync
POST /api/ops/platforms/:platform/test-connection
```

说明：第一版运维监控会实时检查 API、数据库、Redis、本地文件存储、磁盘空间和自动化任务队列；`POST /api/ops/health-snapshots` 会记录当前快照和队列状态，并在数据库异常、队列积压、磁盘不足时触发系统通知事件。`/api/ops/apple-web-gateways` 用于 Apple 官网检查 Worker 节点订阅管理，订阅 URL 和原始节点配置加密写入 `system_parameters`，接口只返回订阅主机、脱敏 URL、保存时间、上次同步时间、最近同步状态 `lastSyncStatus`、最近同步错误 `lastSyncError`、节点名称、国家、协议、状态和失败原因，不返回 token、密码或原始节点串。后台 Apple 节点页和 ID 自动化工作台状态卡都会直接展示当前脱敏订阅、保存时间、上次同步、可用/总节点和同步状态，避免保存后只能在弹窗里确认配置；保存成功但同步失败时页面必须保留当前脱敏订阅并固定提示上次同步失败原因。

`GET /api/ops/apple-web-runtime` 用于只读诊断 Apple 官网 Worker 生产前置条件，会返回当前 `FIRST_RELEASE_MODE`、Worker 开关、Playwright 包/Chromium runtime 是否存在、代理或 sing-box 配置是否存在、会话目录是否存在且当前进程可写、节点数量、脱敏后的代理和控制端 URL、超时、批量参数、当前 Worker 配置指纹 `workerConfigFingerprint` 和生产联调证据。配置 `APPLE_WEB_CHECK_SING_BOX_API_URL` 时，接口会只读请求同 Worker 切换节点一致的 Clash API 路径 `GET /proxies/{APPLE_WEB_CHECK_SING_BOX_SELECTOR}`，返回 `singBoxApiReachable`、`singBoxApiHttpStatus` 和脱敏 `singBoxApiProbeMessage`；控制端不可达、401/403、selector 不存在或超时时，`proxy_or_sidecar` 会显示 error，不能只因 URL 已填写就算 Apple 出口已就绪。`FIRST_RELEASE_MODE=semi_auto` 时会作为 warning 返回，只表示可按半自动运营，不能宣称 unattended full automation；只有改为 `full_auto` 且后续 Worker、动作、余额和平台证据全部通过，才满足全自动发布口径。生产联调证据只从当前 Apple 节点配置之后的最近 `check_status` 成功任务中读取 `resultPayload.source=apple_web_worker`、`workerStatus=success`、`workerConfigFingerprint` 匹配当前运行时配置且带 `applePageEvidence` 的真实 Worker 回写；保存或同步节点订阅后，旧节点/旧配置时代的成功任务不会继续显示为当前生产联调已完成，更换 adapterVersion、headless、超时、会话目录、代理、sing-box、出口检测 URL 或兜底国家后，旧运行时配置下的成功任务也不会点亮当前生产证据。没有这类任务时会显示待验收，不能把 Worker 开关、旧配置证据当成 Apple 登录已联调。该接口不会触发 Apple 登录、不会启动浏览器访问 Apple 官网，也不会返回订阅 token、代理密码、sing-box API secret 或原始节点串；真实出口 IP 检测和 Apple 登录页可达性检测使用 `npm run apple-web:runtime-check -- --strict --apple-login-page`，脚本输出的 `workerConfigFingerprint` 应与该接口当前指纹一致。

Apple 官网 Worker 锁定 `check_status` 任务后，如果执行计划、Playwright、出口检测或页面流程发生非预期异常，后端会把任务写为 `failed`，`errorCode=apple_web_worker_runtime_error`，并写入脱敏的 `resultPayload.source=apple_web_worker`、`workerStatus=failed`、`errorStage=worker_runtime`；不会只记录服务端日志而让任务长期保持 `running`，也不会把运行异常伪造成正常检测。

`GET /api/ops/apple-action-runtime` 用于只读诊断 Apple 高风险动作执行器，会返回 `APPLE_ACTION_WORKER_COMMAND` 是否配置、`APPLE_ACTION_WORKER_ARGS` 是否能解析、strict 合同检查提示、当前执行器配置指纹、支持的动作类型、超时配置和生产动作证据。生产动作证据只从最近的 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 成功任务中读取 `resultPayload.source=apple_action_worker`、`workerStatus=success`、`workerConfigFingerprint` 匹配当前 `APPLE_ACTION_WORKER_COMMAND/ARGS/TIMEOUT` 配置指纹且带 `applePageEvidence` 的真实执行器回写；接口会返回 `productionVerificationByTaskType`，按充值、取消订阅、改手机号、改密保、续费检查逐项显示是否已验收。只有 5 类动作都各自存在当前执行器配置下的真实 Apple 页面成功证据时，`productionVerification.verified` 才会为 true；只跑通过其中一个动作会显示 1/5 待验收，不会把整个 Apple 动作 Worker 标为生产完成。更换执行器命令、参数或超时后，旧执行器配置时代的成功任务不会继续点亮当前生产动作证据。没有这类任务时会显示待验收，不能把脚本配置、旧执行器成功记录、缺官网页面证据的 success 回写或 `npm run apple-action:contract-check -- --strict` 当成 Apple 页面动作已完成；合同检查只证明 5 类合成任务协议都能处理，真实生产仍以当前执行器逐动作 Apple 官网页面证据为准。该接口不会触发 Apple 登录、不会执行充值或取消订阅、不会解密 Apple ID 密码，也不会返回执行器参数中的敏感值。

`GET /api/ops/apple-balance-runtime` 用于只读诊断 Apple 余额执行器，会返回 `APPLE_BALANCE_WORKER_COMMAND` 是否配置、`APPLE_BALANCE_WORKER_ARGS` 是否能解析、strict 合同检查提示、当前执行器配置指纹、支持的任务类型、超时配置和生产余额证据。生产余额证据只从最近的 `check_balance` 成功任务中读取 `resultPayload.source=apple_balance_worker`、`workerStatus=success`、`workerConfigFingerprint` 匹配当前 `APPLE_BALANCE_WORKER_COMMAND/ARGS/TIMEOUT` 配置指纹、`resultPayload.balance` 或 `resultPayload.realTimeBalance` 是非负 Decimal 字符串，且带 `applePageEvidence` 的真实执行器回写；更换执行器命令、参数或超时后，旧执行器配置时代的成功任务不会继续点亮当前生产余额证据。没有这类任务时会显示待验收，不能把系统余额快照、缺官网页面证据的 success、旧配置证据、脚本配置或 `npm run apple-balance:contract-check -- --strict` 当成 Apple 官网实时余额已完成。该接口不会触发 Apple 登录、不会启动余额查询 Worker、不会解密 Apple ID 密码，也不会返回执行器参数中的敏感值。

`POST /api/ops/automation/full-readiness/run` 用于从后台触发只读全自动严格门禁，固定执行仓库内 `scripts/full-automation-readiness.mjs --json`，不会接收用户传入命令、不会登录 Apple、不会请求平台业务 API、不会写数据库或发送通知。接口返回 `ok`、`exitCode`、`latencyMs`、`stdoutTail`、`stderrTail`、`outputTail`、`failedSections` 和 `repairSteps`；页面会展示“还没通过”和“修复顺序”，但这些只是严格门禁输出的结构化待办，不是生产成功证据。命令整体通过前仍不能宣称 unattended full automation。该入口和命令行门禁使用同一脚本，线上仍必须在能访问生产库和 Apple/平台执行环境的机器运行。

`POST /api/ops/automation/smoke-inputs/init` 用于从后台初始化全自动真实 smoke 输入占位模板，固定执行仓库内 `scripts/full-automation-smoke-inputs-init.mjs --json`。该接口不会接收用户传入命令，默认不覆盖已有文件，只把 `scripts/fixtures/*smoke.example.json` 复制到 `/secure` 或 `FULL_AUTOMATION_SMOKE_INPUT_DIR` 指向的安全目录；返回值会包含 `validForSmoke=false`、脱敏后的 `defaultTargetDir`、每个模板的 `created/skipped/error` 状态和下一步动作，并写入 `ops.automation.smoke_inputs.init` 操作日志。它不会登录 Apple、不会请求平台 API、不会写业务数据库、不会保存真实 Apple ID/密码/Token，也不会让 `automation:full-ready` 通过；初始化后仍必须人工编辑这些未跟踪 JSON 文件，填入真实一次性测试账号、后台 Token、平台凭据和安全测试 payload，再运行 `automation:smoke-inputs-check`、各真实 smoke 和生产库证据门禁。

`POST /api/ops/automation/smoke-inputs/plan` 用于从后台生成只读 Smoke 输入填写计划，固定执行仓库内 `scripts/full-automation-smoke-inputs-plan.mjs --json`。该接口不会接收用户传入命令，不会登录 Apple、不会请求平台 API、不会写业务数据库，也不会保存或回显真实账号、密码、Token；返回值会脱敏展示 `defaultTargetDir`、每个 smoke 输入文件的 `placeholderPaths`、`missingRequiredPaths`、`fullAutoWarnings`、传参名、环境变量名和填写提示，并写入 `ops.automation.smoke_inputs.plan` 操作日志。它只帮助运营把 `/secure/*.json` 从模板补成真实测试输入；填写计划无异常也只代表字段形态准备好，不能替代 `automation:smoke-inputs-check`、各真实 smoke 命令和生产库证据门禁。

`POST /api/ops/automation/smoke-inputs/check` 用于从后台运行只读 Smoke 输入预检，固定执行仓库内 `scripts/full-automation-smoke-inputs-check.mjs --json`。该接口不会接收用户传入命令，不会登录 Apple、不会请求平台 API、不会写业务数据库，也不会把预检通过当成 full_auto 通过；返回值只表示当前 `/secure` 或 `FULL_AUTOMATION_SMOKE_INPUT_DIR` 目录里的 smoke 输入文件是否存在、是否仍含占位值、Apple 动作覆盖和平台业务 API 覆盖是否满足真实 smoke 前置要求。接口会脱敏返回 `defaultTargetDir`、`checks`、`nextActions`、命令尾部输出，并写入 `ops.automation.smoke_inputs.check` 操作日志；预检通过后仍必须继续运行各真实 smoke 命令和生产库 `automation:evidence-status:strict` / `automation:full-ready`。

## 14. 网站维护接口

```text
GET /api/maintenance/overview
GET /api/maintenance/announcements
GET /api/maintenance/announcements/active
POST /api/maintenance/announcements
PATCH /api/maintenance/announcements/:id
DELETE /api/maintenance/announcements/:id
GET /api/maintenance/mode
PATCH /api/maintenance/mode
GET /api/maintenance/app-versions
POST /api/maintenance/app-versions
GET /api/maintenance/changelogs
GET /api/maintenance/feature-flags
GET /api/maintenance/feature-flags/effective
POST /api/maintenance/feature-flags
PATCH /api/maintenance/feature-flags/:id
GET /api/maintenance/menu-config
PATCH /api/maintenance/menu-config
GET /api/maintenance/theme-config
PATCH /api/maintenance/theme-config
GET /api/maintenance/system-parameters
POST /api/maintenance/system-parameters
PATCH /api/maintenance/system-parameters/:id
```

说明：

- `GET /api/maintenance/overview` 返回启用公告数、维护模式状态、启用功能开关数、最新版本、最近公告和最近版本。
- 公告列表支持 `page`、`pageSize`、`keyword`、`level`、`enabled`。
- `GET /api/maintenance/announcements/active` 只返回启用、未删除且处于开始/结束时间窗口内的最多 5 条公告；AdminLayout 会把这些公告展示在后台全局公告带。该接口面向已登录后台用户，不等于客户前台网站公告。
- 功能开关列表支持 `page`、`pageSize`、`keyword`、`enabled`。
- `GET /api/maintenance/feature-flags/effective` 返回未删除开关的 `key`、`enabled`、`config` 和 `updatedAt`，供 Admin 前端运行时读取；当前已接入 `featureFlagKey=apple_automation_worker` 控制 ID 自动化工作台菜单、页签和路由访问，后端数据中心也会读取 `sensitive_export` 拦截含敏感字段导出创建、执行和下载。接口失败或 key 不存在时，未声明 `featureFlagKey` 的前端模块默认不拦截；但后端读取的敏感业务开关按安全默认拒绝。
- 版本和更新日志列表支持 `page`、`pageSize`、`keyword`、`status`。
- 菜单配置、主题配置和维护系统参数使用 `system_parameters` 表保存，`group` 固定为 `maintenance`。
- 创建、修改、删除公告，修改维护模式，创建版本，创建/修改功能开关，修改配置和系统参数都会写入 `audit_logs`。
- 维护模式已接入后台 Admin 前端全局路由守卫：`GET /api/maintenance/mode/public` 是公开只读状态接口，前端 `router.beforeEach` 会拦截非允许角色访问业务页面并引导到维护模式页。该能力只作用于后台前端路由，不等同于外层 Nginx/CDN/API 网关级维护拦截。
- 功能开关当前是真实保存、查询和审计的配置库；已声明 `featureFlagKey` 的前端模块会按有效开关快照真实隐藏菜单、清理页签并拦截直接访问，已被后端业务显式读取的 key 会按业务规则硬拦截，未接入 `featureFlagKey` 或未在后端业务逻辑读取的普通 key 仍只是配置记录。
- 菜单配置和主题配置当前会被 AdminLayout 运行时读取并应用：菜单配置支持 `collapsedByDefault`、`showBadges`、`hiddenModules`、`pinnedModules`、`hiddenSections`、`sectionOrder`、`moduleOrder`，会影响后台菜单、全局搜索、工作区页签和当前页面落点；`maintenance`、`feature-flags`、`system-parameters` 会被前端保护，避免误隐藏后无法恢复。主题配置支持 `primaryColor`、`primaryStrongColor`、`density`、`darkSidebar`、`tableStripe`，会通过根容器 class 和 CSS 变量影响主色、密度、侧边栏明暗和表格斑马纹；颜色只接受 `#RRGGBB`，配置读取失败或非法值会回退默认主题。

## 15. 审计日志中心接口补充

```text
GET /api/audit-logs/operation
GET /api/audit-logs/sensitive-access
GET /api/audit-logs/login
GET /api/audit-logs/export
GET /api/audit-logs/permission-changes
GET /api/audit-logs/automation-tasks
GET /api/audit-logs/platform-interfaces
```

说明：

- `operation` 查询 `audit_logs`，支持 `page`、`pageSize`、`keyword`、`module`、`action`、`userId`。
- `sensitive-access` 查询 `sensitive_access_logs`，支持 `keyword`、`module`、`fieldName`、`approved`。
- `login` 查询 `login_logs`，支持 `keyword`、`status`、`abnormal`。
- `export` 查询 `data_export_jobs`，支持 `keyword`、`module`、`status`、`containsSensitive`。
- `permission-changes` 查询权限/角色相关 `audit_logs`。
- `automation-tasks` 查询 `automation_task_logs`，支持 `keyword`、`level`、`taskId`。
- `platform-interfaces` 查询 `platform_sync_logs`，支持 `keyword`、`platform`、`status`。

## 16. 平台接口状态接口

```text
GET /api/ops/platforms
GET /api/ops/platforms/telegram
GET /api/ops/platforms/file-storage
GET /api/ops/platforms/automation-service
GET /api/ops/platforms/:platform/authorization
POST /api/ops/platforms/:platform/authorization
POST /api/ops/platforms/:platform/oauth/start
POST /api/ops/platforms/:platform/oauth/refresh
POST /api/ops/platforms/oauth/refresh-expiring
GET /api/ops/platforms/:platform/oauth/callback
POST /api/ops/platforms/:platform/test-connection
POST /api/ops/platforms/:platform/business-api
POST /api/ops/platforms/:platform/reauthorize
```

显示字段：

- 授权状态
- Token 有效期
- 最近同步时间
- 最近失败原因
- 接口调用次数
- 失败请求数
- 失败日志数
- 最近失败时间
- 重试记录数
- 最近重试时间
- 错误率
- OAuth 授权入口
- 配置检查结果
- 授权配置脱敏状态

说明：

- 运维接口标识支持 `telegram`、`file-storage`、`automation-service`。
- `GET /api/ops/platforms` 聚合授权状态、最近真实执行、最近失败、调用次数、失败请求数、失败日志数、重试记录数、错误率和最新日志；保存授权配置产生的 `authorization_config` 日志只作为配置记录，不会把平台状态标记为已接通。
- 平台接口统计默认基于最近 30 天 `platform_sync_logs` 的真实执行日志；`requestCount=0`、`authorization_config`、`oauth_start`、`oauth_callback`、`oauth_token_exchange`、`oauth_token_refresh` 和 `reauthorize` 不计入调用次数、失败请求数、错误率或最近真实执行，避免把“保存配置、生成授权链接、接收回调记录、换取 Token、刷新 Token 或兼容占位入口”误算成“真实请求平台订单/发货/退款 API”。OAuth token exchange / refresh 成功只作为授权有效期和刷新证据展示，不会点亮平台业务 API 已接通。`file-storage` 和 `automation-service` 的配置检查属于本系统内部组件检查，会写 `requestCount=0`；只有组件状态为 `normal` 时日志才写 `success`，`warning` / `error` 不会伪装成平台 API 成功。
- 授权状态支持 `configured`、`expiring`、`expired`、`not_configured`、`not_required`、`unknown`。
- 平台状态读取会对授权未配置/已过期触发 `platform.auth.invalid`，对 7 天内过期触发 `platform.auth.expiring`，并做事件级小时限流。
- `GET /api/ops/platforms/:platform/authorization` 返回授权配置脱敏状态，只包含 `hasAppKey`、`appKeyTail`、`hasAccessToken`、`tokenExpiresAt` 等，不返回密文或明文；同时返回 `businessApiRequiredOperations`、`businessApiMissingRequiredOperations`、`businessApiRequiredOperationCoveragePassed` 和 `businessApiOperationEvidence`。必需操作默认是 `order_sync`、`delivery_push`、`refund_query`，也可用 `PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS` 调整后台可见和门禁口径；只配置并跑通其中一个模板时，缺失项会继续显示为未覆盖，不能声明订单、发货、退款业务 API 全链路已接通。`businessApiOperationEvidence` 按 `businessApiUrl` 默认操作和 `businessApiOperations` 逐项展示当前配置的最近真实联调成功证据。证据只认当前授权/模板配置 `updatedAt` 之后的 `platform_sync_logs.status=success`、`requestCount>0`、`metadata.action=platform_business_api`、`metadata.externalRequestSent=true`、真实 `httpStatus`、`metadata.responseSuccessEvidence` 回执成功摘要、`operationCode`、`syncType` 都匹配，且 `operationConfigFingerprint` 匹配当前模板/鉴权/签名配置指纹的日志，`authorization_config`、配置更新前的旧成功日志、旧指纹成功日志、缺回执成功摘要的 success 日志、未真实发送外部请求的 success 日志、失败日志和幂等重复拦截日志不会显示为已联调。
- `POST /api/ops/platforms/:platform/authorization` 保存 `appKey`、`appSecret`、`accessToken`、`refreshToken`、`tokenExpiresAt`、`shopName`、`scopes`、`authorizationUrl`、`tokenUrl`、`redirectUri`、`clientIdParam`、`apiPingUrl`、`apiPingMethod`、`businessApiUrl`、`businessApiMethod`、`businessApiSyncType`、`businessApiOperations`、`idempotencyKeyTemplate`、`apiAuthMode`、`apiSignatureMode`、`apiSignatureHeader`、`apiTimestampHeader`、`apiSignaturePayloadTemplate`、`apiSignatureDigestEncoding`、`callbackSignatureMode`、`callbackSignatureLocation`、`callbackSignatureName`、`callbackTimestampName`，敏感字段加密写入 `system_parameters` 的 `platform_auth` 分组，审计日志只记录脱敏摘要；保存配置日志会写 `requestCount=0`，不代表真实请求平台。`apiSignaturePayloadTemplate` 用于按平台文档配置 HMAC 签名前的原文，支持 `{{method}}`、`{{pathWithQuery}}`、`{{timestamp}}`、`{{body}}`、`{{bodyHash}}`、`{{bodyHashBase64}}`、`{{platform}}`、`{{operation}}`、`{{syncType}}`、`{{appKey}}`、`{{accessToken}}`、`{{shopName}}`；留空时使用内置 `method + pathWithQuery + timestamp + bodyHash` 四段式签名。`apiSignatureDigestEncoding` 支持 `hex` 和 `base64`。
- `POST /api/ops/platforms/:platform/oauth/start` 基于已保存的 `appKey`、授权地址和回调地址生成 OAuth 授权链接，创建 10 分钟有效的 state 记录，并写入 `platform_sync_logs` 与 `audit_logs`；授权地址或 Token 地址仍是示例域名时会在创建 state 前拦截并写 `oauth_start` 失败日志；`oauth_start` 只表示本地生成跳转链接，会写 `requestCount=0`，不会作为平台已接通证据。
- `GET /api/ops/platforms/:platform/oauth/callback` 接收平台回调；如配置 `callbackSignatureMode=hmac_sha256`，会先从 Header 或 Query 取签名和时间戳，用已加密保存的 App Secret 校验 HMAC，签名不匹配、缺签名、时间戳超过 5 分钟都会失败；验签和 state 都通过后才会按标准 `authorization_code` 流程调用已保存的 `tokenUrl` 换取 Token，成功后加密保存 `accessToken`、可选 `refreshToken`、有效期和 scope，失败或 Token 地址仍是示例域名则写入 `oauth_token_exchange` 或 `oauth_callback` 失败日志并返回失败状态，不会请求示例 token endpoint；示例 Token URL、缺少 App Key、非法 redirectUri 等请求前阻断会写 `requestCount=0` 和 `metadata.externalRequestSent=false`，真实发出 token endpoint 请求后失败才写 `requestCount=1`；`oauth_callback` 只是回调处理记录，会写 `requestCount=0`，真实外部请求只以 `oauth_token_exchange` 成功日志计入证据。
- `POST /api/ops/platforms/:platform/oauth/refresh` 会使用已加密保存的 `refreshToken` 调用已保存的 `tokenUrl`，按标准 `refresh_token` 流程真实刷新 `accessToken`；缺少 `appKey`、`refreshToken`、`tokenUrl` 或 Token 地址仍是示例域名时会在请求前失败，写 `requestCount=0`、`metadata.externalRequestSent=false` 和具体 `reason`；只有真实发出 token endpoint 请求后成功或平台返回错误，才把刷新日志记为 `requestCount=1`。成功日志会写入当前 `oauthRefreshConfigFingerprint`，该指纹来自 tokenUrl、clientIdParam 和加密 App Key / App Secret 的哈希，不包含明文 Token；任何失败都不会伪造刷新成功。
- 平台 OAuth refresh 可用 `npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json` 做生产等效 smoke；示例模板在 `scripts/fixtures/platform-oauth-refresh-smoke.example.json`。脚本会在调用后台前拒绝示例 URL、`replace_with_*` 和其他占位输入。该命令会调用后台真实刷新接口，只有返回 `status=refreshed`、`tokenRefreshed=true`、脱敏授权摘要里存在 access token 尾号，且默认 `tokenExpiresAt` 是未来时间，同时返回日志满足 `syncType=oauth_token_refresh`、`status=success`、`requestCount>0`、`metadata.action=oauth_token_refresh`、`metadata.externalRequestSent=true`、`metadata.oauthRefreshConfigFingerprint`、`metadata.accessTokenTail` 和未来 `metadata.tokenExpiresAt` 时才通过；可用 `requireRefreshToken=true` 强制校验刷新后仍有 refresh token。它会写 `platform_sync_logs` / `audit_logs`，可能刷新平台 Token，但不会请求 Apple、发送 Telegram、调用平台订单/发货/退款业务 API、提交代码或部署；通过后仍需从能读取生产库的环境运行 `npm run automation:evidence-status:strict`。严格证据门只认 `syncType=oauth_token_refresh`、`metadata.action=oauth_token_refresh`、`requestCount>0`、`externalRequestSent=true`、当前 `oauthRefreshConfigFingerprint`、脱敏 access token 尾号和未来有效期的成功日志；`authorization_config`、`oauth_start`、`oauth_callback`、旧指纹日志和 `requestCount=0` 日志不能纳入 full automation 判断。
- `POST /api/ops/platforms/oauth/refresh-expiring` 会扫描需要授权的平台，对 24 小时内到期、已过期或缺少 access token 且保存了 refresh token 的 OAuth 配置逐个真实刷新，并返回逐项成功/失败统计。
- `POST /api/ops/platforms/:platform/test-connection` 是兼容命名的“配置检查”入口，会写入 `platform_sync_logs` 和 `audit_logs`；配置 `apiPingUrl` 后会真实请求外部平台 API，成功只证明该 Ping 接口可访问，不证明订单、发货或退款 API 全部接通；`apiSignatureMode=hmac_sha256` 时会使用已加密保存的 App Secret 生成签名头和时间戳头，可按 `apiSignaturePayloadTemplate` 和 `apiSignatureDigestEncoding` 生成平台要求的签名；缺少 App Secret 或签名模板变量无效会失败，不会冒充已签名请求成功；未配置 Ping URL 时不会冒充真实平台已接通；Telegram 仅启用通知配置时，配置检查不会发送 Telegram API，会写 `requestCount=0`、`externalRequestSent=false`、`reason=telegram_real_test_required` 的失败日志并提示去通知中心执行真实 Telegram 发送测试或配置真实 Ping URL；Ping URL 未配置、示例 URL、缺 Token/Secret、签名模板错误或自动刷新失败等请求前失败都保持 `requestCount=0`、`externalRequestSent=false`；只有真实发出 Ping HTTP 请求后，才写 `requestCount=1` 和 `externalRequestSent=true`。`requestCount=0` 的配置检查、幂等拦截或示例 URL 拦截日志不会计入平台真实执行证据。`example.com` / `example.net` / `example.org` 及其子域名会在发起 HTTP 前被拦截并写失败日志，防止示例 URL 被误当成真实平台。
- `POST /api/ops/platforms/:platform/business-api` 使用已保存的 `businessApiUrl` / `businessApiOperations`、HTTP 方法、同步类型、`apiAuthMode`、`apiSignatureMode`、`apiSignaturePayloadTemplate` 和加密 Token/Secret 真实请求外部平台业务 API。请求体可传 `operation` 选择 `businessApiOperations` 里的订单同步、发货回传或退款查询模板；未传时兼容旧的单 `businessApiUrl`。后台平台状态页可一键“填入标准模板”，生成 `order_sync`、`delivery_push`、`refund_query` 三类操作示例；这些模板只是占位起点，必须按真实平台文档改 URL、字段、请求头、签名和成功码后再联调，示例域名会在执行前被后端拦截。后台“调用业务 API”会使用页面当前填写的“联调 Payload”“联调 Metadata”和幂等键发起真实请求，Payload / Metadata 必须是 JSON 对象；不再固定发送无业务字段的占位 payload。调用完成后后台会刷新 `businessApiOperationEvidence`，只有对应操作存在当前 `operationConfigFingerprint` 下、带 `responseSuccessEvidence` 回执成功摘要的真实成功日志时才显示“已联调”。操作模板的 `url` 支持在 path/query 中使用模板变量，例如 `/orders/{{payload.orderId}}/delivery?shop={{shopName}}`；协议、host、origin 不允许模板化，防止动态 host 绕过真实接口拦截。操作模板可配置 `idempotencyKeyTemplate`，例如 `delivery_push:{{payload.orderId}}`，或调用时传 `idempotencyKey`；后端只保存 SHA-256 hash 和尾号，若同平台、同操作、同 `syncType` 已有相同幂等键的成功日志，会在刷新 Token、签名和请求外部平台前拦截本次重复请求，写入 `requestCount=0`、`reason=business_api_idempotency_duplicate_success` 和 `externalRequestSent=false`，并返回“未再次请求外部平台”的提示；后台最近联调结果会显示“外部请求：未发送（幂等保护）”，不会把重复发货/退款请求再次发给平台。操作模板可配置 `payloadTemplate`，用 `{{payload.orderId}}`、`{{metadata.xxx}}`、`{{platform}}`、`{{operation}}`、`{{syncType}}`、`{{now}}` 生成平台要求的请求体；还可配置 `requestHeadersTemplate` 生成平台要求的自定义请求头，例如 `{"x-app-key":"{{appKey}}","x-shop-name":"{{shopName}}","x-idempotency-key":"{{metadata.requestId}}"}`，支持变量包含 `payload`、`metadata`、`platform`、`operation`、`syncType`、`now`、`appKey`、`accessToken`、`shopName`。签名模板可用 `{{method}}`、`{{pathWithQuery}}`、`{{timestamp}}`、`{{body}}`、`{{bodyHash}}`、`{{bodyHashBase64}}`、`{{platform}}`、`{{operation}}`、`{{syncType}}`、`{{appKey}}`、`{{accessToken}}`、`{{shopName}}` 生成平台要求的 HMAC 原文，并支持 `hex` / `base64` 摘要。`POST` / `PUT` / `PATCH` / `DELETE` 会把模板结果作为 JSON body 发送，`GET` 会把模板对象编码到 URL query 并且不会发送 body。模板变量缺失、为空或路径不存在时会在请求外部平台前失败，并写入 `requestCount=0`、`metadata.externalRequestSent=false` 以及 `metadata.reason=business_api_url_template_missing_values`、`business_api_template_missing_values`、`business_api_idempotency_template_missing_values` 或 `business_api_header_template_missing_values`；请求头模板非法、URL 模板渲染结果非法、幂等键模板非法、签名模板变量无效会在请求外部平台前失败并写入 `reason=business_api_header_template_invalid`、`business_api_url_template_invalid`、`business_api_idempotency_template_invalid` 或 `api_signature_template_invalid`，不会把错误 URL、错误请求体、重复请求、错误请求头或错误签名发给平台。还可配置 `responseSuccessPath`、`responseCodePath`、`responseSuccessValues`、`responseSuccessCodes`、`responseFailureValues`、`responseFailureCodes` 和 `responseMessagePath` 按平台回执字段判断成功或失败；只要配置了 `responseSuccessPath` 或 `responseCodePath`，平台回执中对应字段缺失、为空或不匹配成功值都会失败，未配置 `responseSuccessValues` / `responseSuccessCodes` 时只接受 true、ok、success、completed、0、200 等标准成功值，自定义路径值为 `fail/failed/failure/error/rejected/unauthorized/forbidden/invalid` 时也会优先判失败。未配置回执路径时，HTTP 200 也必须返回标准成功证据，例如 `success:true`、`ok:true`、`status:success/ok/completed` 或 `code:0/200/ok/success`，空 JSON、纯文本或未知结构不会算业务成功。调用成功会写入脱敏 `metadata.responseSuccessEvidence`，只记录判定来源、字段和值，不保存平台响应正文。调用前会按需真实刷新 OAuth Token；返回 HTTP 失败、模板映射失败、URL 模板错误、幂等键模板错误、重复幂等键、请求头模板错误、签名模板错误、回执字段缺失、缺少标准成功证据、`success:false`、`ok:false`、`status/result=fail/failed/failure/error/rejected` 或非成功 `code/errorCode/errcode` 时写入 `platform_sync_logs.status=failed`，即使同一回执里带 `code=0/200` 也不会把业务 API 未配置、示例 URL、模板缺失数据、URL 配置错误、幂等重复拦截、请求头配置错误、签名配置错误、回执结构不符、无成功证据或平台失败回执伪造成成功。日志只保存 host、方法、操作 code、当前模板/鉴权/签名配置指纹、响应状态、回执成功证据摘要、payload key、request payload key、request header name、idempotency key hash/tail 和 response key，不保存完整业务 payload、请求头值、完整幂等键、平台响应正文或明文密钥/Token。
- 平台业务 API 可用 `npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json` 做生产等效 smoke；示例模板在 `scripts/fixtures/platform-business-api-smoke.example.json`。该命令支持单操作兼容输入，也支持 `operations` 数组批量验证订单同步、发货回传、退款查询等多个操作；设置 `requiredOperations` 或环境变量 `PLATFORM_BUSINESS_API_SMOKE_REQUIRED_OPERATIONS` 后，会在调用后台前强制检查这些操作是否都出现在本次 smoke 中，默认示例要求 `order_sync`、`delivery_push`、`refund_query`，避免只跑通一个发货接口就误认为平台订单/发货/退款全链路已联调。普通单操作 smoke 只证明所选操作；关闭 T1706 或声明 full automation 时，输入必须设置 `requireFullCoverage=true` 或环境变量 `PLATFORM_BUSINESS_API_SMOKE_REQUIRE_FULL_COVERAGE=true`，并覆盖 `order_sync`、`delivery_push`、`refund_query`。如果确实要缩小承诺范围，必须同时设置 `allowRequiredOperationOverride=true` 或 `PLATFORM_BUSINESS_API_SMOKE_ALLOW_REQUIRED_OPERATION_OVERRIDE=true`，且生产证据门禁也必须有同一 required-operation override；否则脚本会在请求后台前失败。设置 `discoverOperations=true` 且未手写 `operations` 时，会先只读调用 `GET /api/ops/platforms/:platform/authorization`，按当前 `businessApiUrl` / `businessApiOperations` 自动生成待验证操作，避免手工漏测某个模板；自动发现模式也会受 `requiredOperations` / `requireFullCoverage` 覆盖检查约束。自动发现到的操作必须有输入幂等键或模板 `idempotencyKeyTemplate`，否则会在发真实请求前失败。脚本会在请求后台前通过 `scripts/smoke-input-guard.mjs` 拒绝 `replace_with_*`、`your-admin-api.example.com`、`example.com/.net/.org`、`.test`、`.invalid` 等示例或占位输入，避免复制模板后误跑。每个操作都会通过后台接口真实写入 `platform_sync_logs` / `audit_logs`，可能刷新平台 Token，并调用已配置的外部平台业务 API。它不会提交代码、部署、发送 Telegram 或修改 Apple 账号。每个操作都必须返回 `requestCount>0`、`externalRequestSent=true`、真实 2xx `httpStatus`、`operationConfigFingerprint`、`metadata.action=platform_business_api` 和带 `mode` / `field` / `value` 的 `responseSuccessEvidence` 才通过；任意操作触发幂等重复拦截、示例 URL、模板缺字段、签名错误、平台失败回执、缺成功证据或缺少必需操作都会让 smoke 整体失败。通过后仍需从能读取生产库的环境重新运行 `npm run automation:evidence-status:strict`，才能把平台业务 API 证据计入 full automation 门禁。
- `POST /api/ops/platforms/:platform/reauthorize` 仅保留兼容入口，会记录 `requestCount=0` 的本地日志并返回需人工/请使用 OAuth start，不作为后台主流程使用；后台平台状态页“授权”按钮会优先读取当前授权配置并调用 `/oauth/start` 生成真实授权跳转。平台专用签名差异、订单/发货/退款 API Adapter 仍需按具体平台补齐。

## 17. 通用列表查询参数补充

所有列表接口统一支持：

```text
keyword
filters
sortBy
sortOrder
page
pageSize
dateRangeShortcut
startDate
endDate
columns
density
savedViewId
```

`dateRangeShortcut` 支持：

- today
- yesterday
- last_7_days
- last_30_days
- this_month
- last_month
- custom

表格视图接口：

```text
GET    /api/user-table-views
POST   /api/user-table-views
PATCH  /api/user-table-views/:id
DELETE /api/user-table-views/:id
POST   /api/user-table-views/:id/set-default
```

查询参数：

```text
tableKey
keyword
page
pageSize
```

保存字段：

```json
{
  "tableKey": "customers",
  "viewName": "我的常用视图",
  "filters": {
    "keyword": "",
    "status": "active",
    "dateShortcut": "last_7_days"
  },
  "sortConfig": {
    "prop": "updatedAt",
    "order": "descending"
  },
  "columns": ["name", "status", "updatedAt"],
  "density": "default",
  "pageSize": 20,
  "isDefault": true
}
```

规则：

- 表格视图按当前登录用户隔离。
- `tableKey + viewName` 在同一用户下唯一。
- 同一用户同一个 `tableKey` 只能有一个默认视图。
- `density` 仅支持 `compact`、`default`、`loose`。
- 创建、更新、删除和设为默认都会写入 `audit_logs`。

## 18. 已实现公共模块接口

### 18.1 客户管理

```text
GET    /api/customers
GET    /api/customers/:id
POST   /api/customers
PATCH  /api/customers/:id
POST   /api/customers/:id/reveal-phone
DELETE /api/customers/:id
```

说明：

- 列表支持 `page`、`pageSize`、`keyword`、`status`、`sourcePlatformId`。
- 手机号列表默认返回 `maskedPhone` 和 `phoneTail`，不直接返回完整手机号。
- 查看完整手机号必须调用 `reveal-phone`，填写查看原因，并拥有 `customer.view_phone` 权限。
- `reveal-phone` 会写入 `sensitive_access_logs` 和 `audit_logs`，日志只记录手机号尾号，不记录完整手机号。
- `reveal-phone` 可选传入 `approvalId`；只有审批单已批准、未过期，并且申请人、模块、字段、对象类型和对象 ID 匹配时，敏感访问日志才记录为已审批。未传审批单仍会按权限和原因记录查看，但 `approved=false`。
- 创建、更新、删除写入 `audit_logs`。
- 前端客户详情页路由为 `/system/customers/detail?id=:id`，第一版聚合客户详情、Apple ID 订单、开通记录和续费任务，兑换码订单和客服工单为后续接入区域。

### 18.2 来源平台设置

```text
GET    /api/source-platforms
GET    /api/source-platforms/:id
POST   /api/source-platforms
PATCH  /api/source-platforms/:id
DELETE /api/source-platforms/:id
```

说明：

- 列表支持 `page`、`pageSize`、`keyword`、`type`、`status`、`sortBy`、`sortOrder`。
- `sortBy` 仅支持 `name`、`code`、`type`、`feeRate`、`feeFixed`、`status`、`createdAt`、`updatedAt`。
- `sortOrder` 支持 `asc`、`desc`。
- `feeRate`、`feeFixed` 使用 Decimal 字段。
- 查询需要 `source_platform.view`，新增、修改、删除需要 `source_platform.manage`。

### 18.3 发货模板

```text
GET    /api/message-templates
GET    /api/message-templates/:id
POST   /api/message-templates
PATCH  /api/message-templates/:id
DELETE /api/message-templates/:id
```

说明：

- 列表支持 `page`、`pageSize`、`keyword`、`type`、`channel`、`status`。
- 后台发货模板页和服务端都固定为 `type=delivery`、`channel=customer_service`，用于兑换码付款后的交付回复内容。
- 兑换码业务设置绑定发货模板时，后端也会校验模板必须是启用的发货客服话术。
- 传入其他 `type` 或 `channel` 会被拒绝，避免通知模板误绑到自动发货流程。
- 模板内容支持 `{{ variable }}` 变量写法，服务端会提取并合并变量。
- 创建、更新、删除需要 `code.delivery_template.manage`。旧权限 `message_template.manage` 仅作为历史账号兼容，不再作为新权限名称使用。

### 18.4 附件中心

```text
GET  /api/attachments
GET  /api/attachments/:id
GET  /api/attachments/:id/download
POST /api/attachments
```

说明：

- 列表支持 `page`、`pageSize`、`keyword`、`businessModule`、`objectType`、`objectId`、`purpose`。
- 上传字段名为 `file`，可选业务归属字段为 `businessModule`、`objectType`、`objectId`、`purpose`、`remark`。
- 查询需要 `attachment.view`，上传需要 `attachment.upload`，下载需要 `attachment.download`。

## 19. 已实现 Apple ID 管理接口

### 19.1 Apple ID 管理

```text
GET    /api/apple/accounts
GET    /api/apple/accounts/:id
POST   /api/apple/accounts
POST   /api/apple/accounts/import
PATCH  /api/apple/accounts/:id
POST   /api/apple/accounts/:id/reveal-secret
DELETE /api/apple/accounts/:id
```

说明：

- 列表支持 `page`、`pageSize`、`keyword`、`status`、`currency`、`region`、`locked`、`sortBy`、`sortOrder`。
- `sortBy` 支持 `appleId`、`region`、`currency`、`currentBalance`、`balanceCostAmount`、`averageCost`、`status`、`isManuallyLocked`、`createdAt`、`updatedAt`；`sortOrder` 支持 `asc` / `desc`。
- 列表和详情默认只返回 `appleIdMasked` 和 `appleIdTail`，不返回完整 Apple ID 密码、密保、手机号、备用邮箱。
- `password`、`securityInfo`、`phone`、`recoveryEmail` 写入时加密保存。
- `currentBalance`、`balanceCostAmount`、`averageCost` 使用 Decimal。
- API 字段 `balanceCostAmount` 表示当前余额对应的人民币总成本，不是平均成本。
- 后台页面给用户填写“平均成本”时，会先换算成 `currentBalance × 平均成本` 再提交给 `balanceCostAmount`。
- `averageCost = balanceCostAmount / currentBalance`，余额为 0 时总成本必须为 0。
- 创建、更新、删除写入 `audit_logs`，审计日志中敏感字段只记录 `[encrypted]`。
- 查看完整 Apple ID、密码、密保、手机号、备用邮箱必须调用 `reveal-secret`，并填写查看原因。
- `reveal-secret` 会写入 `sensitive_access_logs` 和 `audit_logs`，日志不记录完整明文。
- `reveal-secret` 可选传入 `approvalId`；只有审批单已批准、未过期，并且申请人、模块、字段、对象类型和对象 ID 匹配时，敏感访问日志才记录为已审批。未传审批单仍会按权限和原因记录查看，但 `approved=false`。
- `reveal-secret` 响应头禁止缓存。
- 批量导入每批最多 500 行，支持逗号或制表符分隔文本，支持首行表头。
- 批量导入字段顺序：`appleId,password,region,currency,currentBalance,balanceCostAmount,phone,recoveryEmail,remark`。
- 批量导入走 API 原始字段，`balanceCostAmount` 需要填人民币总成本；如果只知道平均成本，需要先用余额乘以平均成本。
- 批量导入会逐行返回成功/失败结果；已存在账号和本批次重复账号不会导入。
- 批量导入会加密保存敏感字段，并写入 `audit_logs`，审计日志不记录敏感明文。

批量导入请求：

```json
{
  "accounts": [
    "appleId,password,region,currency,currentBalance,balanceCostAmount,phone,recoveryEmail,remark",
    "demo@example.com,Aa123456,US,USD,100,650,18800000000,backup@example.com,主账号"
  ]
}
```

批量导入响应：

```json
{
  "totalCount": 1,
  "successCount": 1,
  "failedCount": 0,
  "accounts": [],
  "errors": []
}
```

查看敏感字段请求：

```json
{
  "field": "password",
  "reason": "售后登录核对"
}
```

`field` 支持：

- `appleId`
- `password`
- `securityInfo`
- `phone`
- `recoveryEmail`

查看敏感字段响应：

```json
{
  "accountId": "uuid",
  "field": "password",
  "label": "密码",
  "value": "完整明文，只在本次响应返回",
  "revealedAt": "2026-06-18T00:00:00.000Z"
}
```

权限：

- `apple.account.view`
- `apple.account.view_full`
- `apple.account.create`
- `apple.account.update`
- `apple.account.delete`
- `apple.secret.view_password`
- `apple.secret.view_security`
- `apple.secret.view_phone`
- `apple.secret.view_email`

### 19.2 Apple ID 余额流水

```text
GET  /api/apple/accounts/:accountId/topups
POST /api/apple/accounts/:accountId/topups
GET  /api/apple/accounts/:accountId/consumptions
POST /api/apple/accounts/:accountId/consumptions
```

充值请求字段：

| 字段         | 类型    | 说明                                |
| ------------ | ------- | ----------------------------------- |
| faceValue    | Decimal | 充值面值                            |
| costAmount   | Decimal | 本次充值的人民币总成本              |
| giftCardCode | string  | 礼品卡代码/充值代码，选填，加密保存 |
| remark       | string  | 备注                                |

消费请求字段：

| 字段   | 类型    | 说明     |
| ------ | ------- | -------- |
| amount | Decimal | 消费金额 |
| reason | string  | 消费原因 |
| remark | string  | 备注     |

规则：

- 充值后：`新余额 = 原余额 + faceValue`。
- 充值后：`新余额人民币成本 = 原余额人民币成本 + costAmount`。
- 充值后：`新平均成本 = 新余额人民币成本 / 新余额`。
- 后台充值弹窗给用户填写的是“本次平均成本”，保存前会换算成 `faceValue × 本次平均成本` 再提交给 `costAmount`。
- 消费时：`本次消费成本 = 消费金额 × 消费时平均成本`。
- 消费后：`余额 = 消费前余额 - 消费金额`。
- 消费后：`余额人民币成本 = 消费前成本 - 本次消费成本`。
- 消费金额不得超过当前余额。
- 礼品卡代码只属于 Apple ID 充值记录，不属于兑换码库存。
- 礼品卡完整代码加密保存，列表只返回 `giftCardCodeTail`。
- `giftCardCodeHash` 唯一，用于防重复录入。

权限：

- 查询流水需要 `apple.balance.view`。
- 录入充值需要 `apple.balance.topup`。
- 录入消费第一版使用 `apple.balance.adjust`。

## 20. ID 业务 V2 订单只读管理

```text
GET /api/id-business-v2/orders
GET /api/id-business-v2/orders/:id
```

列表查询参数：

- `page`、`pageSize`
- `keyword`
- `customerId`
- `serviceOptionId`
- `accountId`
- `settlementPlatformOptionId`
- `status`
- `openedFrom`、`openedTo`，格式为 `YYYY-MM-DD`
- `sortBy`、`sortOrder`

`status` 支持 `draft`、`pending`、`waiting_external`、`processing`、`completed`、`refunded`、
`cancelled` 和 `failed`。`waiting_external` 表示续费目标订单正在等待 Apple Worker 或人工执行，
不代表已扣余额或已开通。`sortBy` 支持排序、订单号、各金额成本、消耗余额、状态、开通时间、到期
时间、创建时间和更新时间。

列表与详情直接读取 V2 订单表。金额和成本返回 Decimal 字符串；客户网站账号和 Apple ID 只返回
脱敏值，不返回密文、哈希或幂等键。接口只读，要求 `apple.order.view` 权限；订单创建、匹配、扣款、
退款、取消、修改和删除不属于该接口。

### 20.1 V2 订单候选 ID 匹配

```text
GET /api/id-business-v2/orders/matching-candidates
```

查询参数：

- `serviceOptionId`：必填，启用的 V2 开通业务 UUID。
- `balanceAmount`：必填，本次预计消耗的 Apple 余额，必须大于 0，最多 4 位小数。
- `limit`：选填，返回候选数量，默认 20，范围 1 至 50。

接口要求 `apple.order.create` 权限。后端从开通业务直接绑定的国家确定匹配国家，并要求业务所属
全局分类、国家默认货币和正数业务金额均有效。ID 资料与开通业务直接引用同一个国家 UUID，候选只在
`account.countryOptionId === service.countryOptionId` 时匹配；接口不查询地区选项，也不比较国家名称。

候选只包含未删除且启用的 ID 资料、固定 `normal` 状态、余额足够，并且没有尚未到期全局活动锁或
当前业务活动锁的账号。返回值包含匹配条件、逐级筛选数量、建议候选 ID 和脱敏候选列表；列表金额
使用 Decimal 字符串，不返回 Apple ID 密文、哈希、密码或锁令牌。

该接口没有写操作：不会创建订单、创建锁、扣减余额、写流水或写开通记录。候选可能在查询后被其他
请求占用，V2504 的订单写事务必须重新检查条件并取得数据库锁后才能确认使用。

### 20.2 V2 订单锁和消费幂等合同

V2504 不单独开放手工锁定或“标记已扣款”接口。锁定能力由
`IdBusinessV2OrderLockService` 提供给后续订单录入和余额扣减 Service，并要求在一个 Prisma 写事务
中调用。

锁定流程会使用 PostgreSQL `FOR UPDATE` 锁订单和 V2 ID，重新校验订单状态、业务国家 UUID、ID 国家 UUID、固定
`normal` 状态、最新余额及活动锁。过期活动锁先原子改为 `expired` 并保存审计；完全相同的同订单锁
请求返回幂等重放，不同内容或其他订单的全局/同业务锁返回冲突。数据库活动锁部分唯一索引负责处理
最后的并发竞争。

订单消费前必须调用同一 Service 的事务内保护方法。该方法按订单锁行，并查询
`(orderId, order_consumption)` 唯一流水：相同幂等键返回原流水，不同幂等键拒绝重复扣款；没有原
流水时还必须确认订单持有有效 ID 锁。保护方法本身不扣余额、不创建流水，也不能跨事务当作成功凭证；
V2506 必须在同一事务剩余步骤中完成扣款、流水、利润和订单状态提交。

### 20.3 V2 订单录入

```text
GET  /api/id-business-v2/orders/entry-options
POST /api/id-business-v2/orders
```

两个接口都要求 `apple.order.create` 权限。`entry-options` 可传 `customerKeyword`，返回最多 50 个启用
客户、按“国家 -> 全局业务分类 -> 该国家开通业务”组装的启用业务树，以及带 Decimal 固定手续费
和百分比手续费的启用结算平台。每项开通业务返回 Decimal 业务金额和由国家派生的三位货币代码；
不返回客户完整手机号或其他敏感字段。

创建请求字段：

- `customerId`、`serviceOptionId`、`accountId`
- `settlementPlatformOptionId`、`platformOrderNo`，均可选；填写平台订单号时必须选择结算平台
- `websiteAccount`，可选，后端加密、哈希并脱敏保存
- `receivedAmount`，最多 4 位小数且不能为负数
- `balanceAmount`，最多 4 位小数且必须大于 0
- `openedAt`、`dueAt`，到期时间必须晚于开通时间和当前时间
- `lockScope`，可选，默认 `by_service`
- `idempotencyKey`，8 至 100 位安全字符
- `sortOrder`、`remark`

后端在同一 Prisma 事务中校验启用客户、业务和结算平台，创建 `pending` 订单，并调用 V2504 的行锁
服务重新检查目标 ID 后创建活动锁、绑定订单和写审计。结算平台手续费按
`固定手续费 + 实收金额 × 百分比 ÷ 100` 由服务端 Decimal 计算，前端不能提交最终手续费或利润。
平台订单重复、ID 已锁、状态/国家/余额变化或数据库唯一冲突都会让整笔事务失败。

响应返回脱敏订单、锁摘要、`idempotentReplay` 和固定的
`nextStep=waiting_balance_consumption`，不返回网站账号明文、哈希、订单内部幂等键或锁令牌。完全
相同的幂等请求返回原订单，不重复创建或锁定；内容不同时返回 HTTP 409。

该接口不会扣减 ID 余额、创建余额流水、写余额成本或利润、创建开通记录，也不会返回完成状态。以上
动作分别由 V2506 和 V2508 的后续事务实现。

### 20.4 V2 订单余额扣减和利润

```text
POST /api/id-business-v2/orders/:id/consume-balance
```

接口要求 `apple.order.create` 权限，请求体：

```json
{
  "idempotencyKey": "consume-8-to-100-safe-characters"
}
```

后端在一个 Prisma 事务中锁定订单和绑定的 V2 ID，复核订单状态、业务国家 UUID、ID 国家 UUID、固定 `normal`
状态、最新余额与本订单有效活动锁。随后按扣减前移动平均成本计算本次余额人民币成本，创建
`order_consumption` debit 不可变流水，原子更新 ID 余额、人民币总成本、订单成本、利润和状态。

利润固定由服务端按以下公式计算，前端不能提交：

```text
利润 = 实收金额 - 平台手续费 - 本次余额成本 - 退款成本
```

订单 `accountCostAmount` 保存 ID 的 `purchaseCost` 资产成本快照，便于查看原表格中的“ID 成本”，
但不会在同一个 ID 的每笔订阅订单里重复扣除。负利润按真实结果保存，不会改写为 0。

成功响应包含脱敏订单、余额消费流水摘要、`idempotentReplay` 和
`nextStep=waiting_activation_record`。响应与审计都不返回幂等键、锁令牌或任何账号密文。新扣款只
把订单推进到 `processing`；接口不会创建开通记录，也不会返回“已完成”。

完全相同的幂等请求返回原流水，不再次扣减。不同幂等键重复消费、余额不足、锁失效、数据映射变化、
流水证据不一致、Decimal 溢出或唯一约束竞争均返回明确失败，且事务内所有余额、流水和订单写入回滚。

### 20.5 V2 订单修改、退款、取消和软删除

```text
PATCH  /api/id-business-v2/orders/:id
POST   /api/id-business-v2/orders/:id/refund
POST   /api/id-business-v2/orders/:id/cancel
DELETE /api/id-business-v2/orders/:id
```

修改、退款和取消要求 `apple.order.update` 权限；软删除要求 `apple.order.delete` 权限。列表和详情响应
同时返回后端按订单状态计算的 `operations`，包含 `canConsume`、`canEdit`、`canEditCore`、
`canRefund`、`canCancel` 和 `canDelete`，前端只据此展示入口，后端仍会再次校验状态。

修改请求必须携带 `expectedUpdatedAt`。如果订单已被其他请求修改，接口返回 HTTP 409，不能用旧页面
数据覆盖新结果。`draft`、`pending` 订单可修改客户、业务、使用 ID、消耗余额和锁定范围；修改这些
字段时会在同一个事务中释放原活动锁、重新校验候选并创建新锁。已有消费或开通证据后，这些核心字段
固定不可修改；仍允许修正结算平台、平台订单号、实收金额、网站账号、时间、排序和备注，平台手续费
与利润由服务端重新计算。网站账号继续只保存密文、哈希和脱敏值。

取消请求：

```json
{
  "reason": "确认业务未开通，取消订单",
  "idempotencyKey": "cancel-8-to-100-safe-characters"
}
```

未扣款订单只释放活动锁并进入 `cancelled`，不会伪造余额反向流水。已扣款但没有开通记录的订单，会
按原 `order_consumption` 流水的余额和人民币成本精确写入一条
`order_consumption_reversal` credit 流水，再原子恢复 ID 余额与余额成本。已经存在开通记录的订单
不能取消，必须按真实售后结果退款。

退款请求：

```json
{
  "refundCostAmount": "7.0000",
  "reason": "客户退款，记录实际承担成本",
  "restoreBalance": false,
  "idempotencyKey": "refund-8-to-100-safe-characters"
}
```

退款只适用于 `processing`、`completed`。`refundCostAmount` 必填并参与服务端利润重算。默认
`restoreBalance=false`，只保存真实退款成本，Apple 余额和原消费流水保持不变；只有明确确认业务未
开通时才可传 `restoreBalance=true`。后端检测到开通记录会拒绝恢复，允许恢复时使用与取消相同的
精确反向流水，不按当前平均成本猜算。

取消和退款响应包含脱敏订单、可选的 `reversalLedger`、`balanceRestored`、`lockReleased` 和
`idempotentReplay`。同一完整幂等键重试只返回原证据；反向流水已由其他请求创建时返回冲突，不会
重复增加余额。

软删除请求体只包含 2 至 500 字操作原因。只有 `refunded`、`cancelled`、`failed` 订单可以删除；
接口仅写 `deletedAt` 并释放残留活动锁。订单、消费与反向流水、退款成本和审计记录均保留，查询接口
默认排除软删除记录，不提供物理删除账务数据的 HTTP 入口。

### 20.6 V2 手工续费（当前接口）

```text
GET  /api/id-business-v2/renewals/workbench/manual-renewal-options
POST /api/id-business-v2/renewals/:activationId/manual-renewals
```

接口要求 `apple.renewal_task.view`、`apple.renewal_task.update` 和 `apple.order.create` 权限。
`manual-renewal-options` 返回启用的结算平台和按国家、全局业务分类组织的启用业务，并返回业务金额
及国家派生货币。页面选择业务后自动带入业务金额，最终提交金额仍由后端重新校验。

创建字段：

- `serviceOptionId`：必填，业务的国家 UUID 必须与当前 ID 的国家 UUID 完全相同
- `settlementPlatformOptionId`、`platformOrderNo`：可选；填写订单号时必须选择平台
- `receivedAmount`：最多 4 位小数且不能为负数
- `balanceAmount`：最多 4 位小数且必须大于 0
- `openedAt`、`dueAt`：开始时间不得早于原到期时间，到期时间必须更晚
- `idempotencyKey`：8 至 100 位安全字符
- `sortOrder`、`remark`

成功响应返回已完成订单、新开通记录、唯一消费流水、扣款前后余额及人民币成本、移动平均成本和利润。
后端在一个 Prisma 事务中完成全部写入，余额不足、国家 UUID 不匹配、活动锁冲突或任一步失败时整笔回滚。
`appleAutomationUsed=false`，接口不会登录 Apple 官网，也不会创建 Worker、验证码或设备确认任务。

### 20.7 历史 V2 自动化开通请求（当前未注册）

```text
GET  /api/id-business-v2/renewals/workbench/open-options
POST /api/id-business-v2/renewals/:activationId/open-requests
```

两个接口同时要求 `apple.renewal_task.view`、`apple.renewal_task.update` 和
`apple.order.create` 权限。`open-options` 只返回启用的结算平台及 Decimal 字符串手续费。

创建请求字段：

- `settlementPlatformOptionId`、`platformOrderNo`，均可选；填写订单号时必须选择平台
- `receivedAmount`，最多 4 位小数且不能为负数
- `balanceAmount`，最多 4 位小数且必须大于 0
- `openedAt`、`dueAt`；新开通时间不能早于原到期时间，新到期时间必须更晚
- `idempotencyKey`，8 至 100 位安全字符
- `sortOrder`、`remark`

后端在事务中锁定来源开通记录和 ID，校验来源仍在续费工作台、原订单已完成、ID 启用且状态为
`normal`、余额足够，并拒绝其他活动续费操作或无关订单锁。成功只创建 `waiting_external` 目标订单
和 `waiting_worker` 续费操作；活动操作会从普通订单匹配和锁定流程中占用该 ID。

接口不会扣余额、写余额流水、计算余额成本或利润，也不会创建新开通记录。响应固定包含
`systemBalanceConsumed=false`、`activationCreated=false`、
`appleOfficialOpenExecuted=false`、`appleWorkerRequired=true` 和
`nextStep=waiting_apple_execution`。完全相同的幂等请求返回原操作和订单；不同内容复用幂等键、同一
来源重复创建、余额不足或并发占用均返回 HTTP 409。

目标订单不能通过现有订单管理接口人工扣款或标记完成。Apple 官网真实执行、系统扣款和新开通记录
必须等待 V2606 Worker 与 V2607 结果证据事务，不能用本接口的“请求已创建”冒充成功。

### 20.8 历史 V2 取消自动续费请求（当前未注册）

```text
POST /api/id-business-v2/renewals/:activationId/cancel-requests
```

接口要求 `apple.renewal_task.view` 和 `apple.renewal_task.update` 权限。请求体：

```json
{
  "reason": "客户确认到期后不再续费",
  "idempotencyKey": "cancel-renewal-8-to-100-safe-characters"
}
```

`reason` 去除首尾空白后必须为 2 至 2000 个字符。后端锁定来源开通记录和 ID，校验记录仍在续费
工作台、原订单已完成、ID 启用且状态正常，并拒绝重复取消、其他活动续费操作和无关订单锁。

成功只创建一条 `operationType=cancel`、`status=waiting_worker`、
`appleOfficialExecuted=false` 的续费操作，`targetOrderId` 固定为空。数据库约束同时保证开通操作
必须有目标订单、取消操作不能绑定目标订单且必须有取消原因。

接口不会创建订单、余额流水或旧自动化任务，不修改系统余额、余额成本、原开通记录或到期时间。响应
固定包含 `sourceActivationChanged=false`、`systemBalanceChanged=false`、
`appleOfficialCancellationExecuted=false`、`appleWorkerRequired=true` 和
`nextStep=waiting_apple_cancellation`。完全相同的请求幂等返回原操作；不同内容复用幂等键、重复来源
或并发占用返回 HTTP 409。Apple 官网真实关闭自动续费必须等待 V2606 Worker 和 V2607 页面证据。

### 20.9 历史 V2 Apple Worker 运行状态与重试（当前未注册）

```text
GET  /api/id-business-v2/renewals/workbench/worker-runtime
POST /api/id-business-v2/renewals/operations/:operationId/retry-worker
POST /api/id-business-v2/renewals/operations/:operationId/manual-input
```

运行状态接口要求 `apple.renewal_task.view`，返回 Worker 循环是否启用、动作执行器配置错误、当前
配置指纹、破坏性动作总开关、充值/开通/取消三类配方是否就绪，以及等待、执行中、待验证、转人工和
失败队列数量。`workerLoopEnabled=true` 不能解释为三类动作已经可以自动执行，必须读取每类动作的
`automaticReady`。

重试接口要求 `apple.renewal_task.view` 和 `apple.renewal_task.update`。仅 `waiting_manual`、
`failed` 状态可直接重试；`waiting_verification` 必须使用 `manual-input` 提交一次性验证码或设备
确认。验证码只接受 4 至 12 位数字，加密保存并按服务端 TTL 单次消费；设备确认不保存验证码字段。
消费、过期或解密失败都会清除密文，只保留输入类型、长度、提交人和生命周期审计元数据。接口成功
只表示重新排队，不表示 Apple 官网执行成功。

Worker 只在外部执行器返回匹配动作的 Apple 官方 HTTPS 页面证据后，将操作写成
`external_succeeded_pending_settlement` 和 `appleOfficialExecuted=true`。缺配方或资料转人工，
验证码、设备确认和 CAPTCHA 转等待验证，执行错误写失败原因。V2606 不执行本地结算：系统扣款、
新开通记录、原开通状态变更和失败后的占用释放仍属于 V2607，不能把“官网成功待结算”显示为业务
已经完成。

### 20.9 V2 续费结果证据、结算重试与失败处置

```text
GET  /api/id-business-v2/renewals/operations/:operationId
POST /api/id-business-v2/renewals/operations/:operationId/retry-settlement
POST /api/id-business-v2/renewals/operations/:operationId/resolve-failure
```

详情接口要求 `apple.renewal_task.view`，返回脱敏 ID、来源开通记录、本次结果开通记录、目标订单财务
快照、礼品卡状态、结构化 Apple 官网证据、Worker/结算次数、最新人工验证接管元数据和失败处置。
它不返回完整 Apple ID、密码、网站账号、礼品卡、验证码、接管密文、Worker 输入或原始结果 JSON。

`retry-settlement` 还要求 `apple.renewal_task.update`。它只允许重新执行已经取得官网成功证据但
仍为 `external_succeeded_pending_settlement` 的本地事务，不会再次登录 Apple 或执行官网动作。
开通结算原子扣减余额与移动平均成本、创建消费流水、计算利润、完成订单并创建新开通记录；取消只
关闭未来自动续费并保留当前权益；充值只核验原系统入账和官网兑换证据，不重复加余额。

失败处置请求体：

```json
{
  "reason": "已确认 Apple 官网未执行，关闭并回退系统占用",
  "idempotencyKey": "failure-resolution-8-to-100-safe-characters"
}
```

接口要求 `apple.renewal_task.view` 和 `apple.renewal_task.update`，只接受未取得官网成功证据的
`failed`、`waiting_manual` 或 `waiting_verification` 操作。充值失败冲销还要求管理员或
`apple.balance.adjust`：服务端会真实撤回礼品卡入账、写反向流水并扣回余额与成本；开通失败把等待
订单改为失败且不生成账务和开通记录；取消失败不修改当前权益。相同幂等键和原因可安全重放，其他
内容重复处理返回冲突。

所有 `completed` 操作必须引用不可变官网证据并拥有 `settledAt`。数据库拒绝证据修改/删除和无证据
完成；本地结算失败保留“官网成功待结算”状态和独立错误，不能显示业务完成。

### 20.10 V2 汇率采集

```text
GET  /api/id-business-v2/exchange-rates
GET  /api/id-business-v2/exchange-rates/overview
GET  /api/id-business-v2/exchange-rates/runtime
POST /api/id-business-v2/exchange-rates/collect
GET  /api/id-business-v2/exchange-rates/:id
```

全部接口要求 `apple.exchange_rate.view`；人工采集还要求
`apple.exchange_rate.collect`。列表查询参数包括：

- `page`、`pageSize`
- `keyword`
- `status=running|success|failed`
- `triggerType=manual|scheduled|system`
- `provider=binance|okx`
- `collectedFrom`、`collectedTo`
- `sortBy`、`sortOrder`

列表只返回批次摘要和综合快照摘要。详情返回一个批次、综合快照、Binance/OKX 买入和卖出四个方向
快照，以及各方向持久化的有效广告样本。样本不包含商家 ID、昵称或公开用户 ID。

`overview` 必须分开返回 `latestRun` 与 `lastSuccess`。当最新真实尝试失败时，
`latestRun.status=failed` 并携带结构化安全错误；`lastSuccess` 仍指向最后成功快照，页面不得把它
解释为最新尝试成功。`runtime` 返回自动采集开关、间隔、启动采集、下次计划、本实例状态、数据库
运行批次、最后成功和两个真实来源契约。

`POST /collect` 创建一个 `triggerType=manual` 的新批次，成功响应才包含本次汇率结果。当前实例或
数据库已有采集运行时返回 HTTP 409；上游平台、过滤或计算失败时保存失败批次并返回明确错误，不读取
旧快照、缓存或默认价补出成功。接口不提供修改、删除或人工标记成功能力。
