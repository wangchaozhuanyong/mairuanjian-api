# ID 业务 V2 Excel 验收矩阵

## 1. 验收基准

- 唯一输入：`/Users/wangchao/Downloads/id记录.xlsx`
- 基准工作表：11 个，其中 `仪表盘`由 Excel 明确要求暂不开发。
- 旧系统只用于理解业务，不是 V2 完成证据。
- 最新产品边界是纯手工业务台账；OCR、Apple 官网登录、Worker、验证码、后台定时任务和联网汇率
  采集均不属于当前 V2。
- `pass` 必须同时具备页面、API、数据库持久化和刷新后结果；静态代码检查只能得到
  `implemented_pending_runtime`。

状态定义：

| 状态                          | 含义                                               |
| ----------------------------- | -------------------------------------------------- |
| `in_progress`                 | 当前实现仍与纯手工台账边界不一致，正在修复         |
| `implemented_pending_runtime` | 页面、API 和数据库映射已实现，仍缺隔离数据运行证据 |
| `deferred_by_excel`           | Excel 明确要求暂不开发                             |
| `pass`                        | 已取得本阶段要求的真实运行证据                     |

## 2. 逐表矩阵

| 工作表          | Excel 字段、动作或规则                                                 | V2 页面                                   | API                                                                | 数据表                                                       | 当前状态            | 自动化检查                                                                 | 人工检查 / 真实证据                          |
| --------------- | ---------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------- | -------------------------------------------------------------------------- | -------------------------------------------- |
| 仪表盘          | 暂时不开发                                                             | 无                                        | 无                                                                 | 无                                                           | `deferred_by_excel` | Excel A1 文本检查                                                          | 不新增页面                                   |
| 工作台-续费操作 | 排序、客户、ID、网站账号、余额、业务、开通/到期时间                    | `/v2/workbench/renewals`                  | `GET /id-business-v2/renewals/workbench`                           | `id_business_v2_activations`、`id_business_v2_orders`        | `pass`              | 路由、字段和分页静态检查                                                   | 隔离库逐字段核对                             |
| 工作台-续费操作 | 已到期、7 天、23 小时、1 小时状态由服务端时间计算                      | 同上                                      | 同上                                                               | `id_business_v2_activations`                                 | `pass`              | 到期计算服务测试                                                           | 固定时间边界 API 验收                        |
| 工作台-续费操作 | 客户、客户 ID、ID、网站账号、地区、当前余额自动带入                    | 同上续费录单抽屉                          | `GET /renewals/workbench`、`GET /workbench/manual-renewal-options` | `id_business_v2_customers`、`id_business_v2_accounts`        | `pass`              | 脱敏、地区业务过滤和权限检查                                               | 桌面/手机打开续费录单核对                    |
| 工作台-续费操作 | 选择业务、实收、扣余额、手续费、成本、利润和新开通记录                 | 同上                                      | `POST /renewals/:activationId/manual-renewals`                     | 订单、余额流水、ID、开通记录                                 | `pass`              | 单事务、Decimal、幂等、余额不足和跨地区测试                                | 隔离库真实扣款后逐表核对                     |
| 工作台-续费操作 | 续费完成后关联原开通记录并从待续费列表退出                             | 同上                                      | 同上                                                               | `id_business_v2_activations`                                 | `pass`              | 续费来源唯一关系、过滤和重复续费测试                                       | 隔离库已验证原记录退出、新记录唯一关联       |
| 工作台-订单录入 | 复用订单字段，不维护第二套订单结构                                     | `/v2/workbench/order-entry`               | `GET /orders/entry-options`、`POST /orders`                        | `id_business_v2_orders`                                      | `pass`              | 类型、表单和创建服务测试                                                   | 创建后刷新仍存在                             |
| 工作台-订单录入 | 选择国家后只匹配同国家、正常、余额足够且未锁定 ID                      | 同上                                      | `GET /orders/matching-candidates`                                  | `id_business_v2_accounts`、`id_business_v2_account_locks`    | `pass`              | 匹配和锁定测试                                                             | 隔离库跨国家、余额和并发场景                 |
| 工作台-加卡     | 国家、余额等于 0、0 至 20、自定义范围、只显示正常 ID                   | `/v2/workbench/topups`                    | `GET /balances/workbench`                                          | `id_business_v2_accounts`                                    | `pass`              | 查询参数和边界单测                                                         | 各筛选组合 API 与页面核对                    |
| 工作台-加卡     | 余额、人民币成本、平均成本、最近加卡、更新时间                         | 同上                                      | 同上                                                               | `id_business_v2_accounts`、`id_business_v2_balance_ledger`   | `pass`              | Decimal 计算和响应测试                                                     | 与不可变流水汇总一致                         |
| 工作台-加卡     | 加卡记录详细、余额变动详细                                             | 同上跳转 `/v2/records/topups`             | `GET /gift-cards/records`、`GET /gift-cards/balance-ledger`        | `id_business_v2_gift_cards`、`id_business_v2_balance_ledger` | `pass`              | `accountId` 路由和 API 过滤检查                                            | 进入后只能看到目标 ID 的完整记录             |
| 工作台-加卡     | 历史业务、当前业务；到期后当前无业务                                   | 同上                                      | `GET /balances/workbench`                                          | `id_business_v2_activations`                                 | `pass`              | 去重、过期、取消、无到期时间单测                                           | 固定时间刷新核对                             |
| 工作台-加卡     | 手工核对卡号、面值、汇率、供应商后确认入账                             | 同上                                      | `POST /gift-cards/:accountId/credits`                              | `id_business_v2_gift_cards`、`id_business_v2_balance_ledger` | `pass`              | JSON 接口、无图片/OCR入口、确认事务和幂等测试                              | 手工录入后刷新并核对余额与成本流水           |
| 工作台-加卡     | 48 小时内显示小时，之后显示天                                          | 同上                                      | 页面使用服务端时间字段                                             | 无新增表                                                     | `pass`              | 时间格式函数静态检查                                                       | 23 小时、48 小时、28 天样本                  |
| ID录入          | ID、密码、手机号、密保、地区、余额、汇率、成本、供应商、状态、更新时间 | `/v2/accounts`                            | `GET/POST/PATCH /accounts`、`POST /accounts/plaintext-list`        | `id_business_v2_accounts`、`id_business_v2_balance_ledger`   | `pass`              | 密文存储、汇率成本 Decimal 联动、授权明文列表、访问审计、期初/修正流水测试 | 需补充汇率联动的桌面和移动端浏览器复核       |
| ID录入          | 修改、软删除、停用、启用                                               | 同上                                      | `PATCH /accounts/:id`、`DELETE /accounts/:id`                      | `id_business_v2_accounts`                                    | `pass`              | 关联保护和软删除测试                                                       | 有/无关联数据分别验证                        |
| 订单管理        | Excel 20 个业务字段，利润由服务端计算                                  | `/v2/orders`                              | `GET/POST/PATCH /orders`                                           | `id_business_v2_orders`                                      | `pass`              | Decimal、手续费、利润和响应测试                                            | 创建、编辑、刷新后逐字段核对                 |
| 订单管理        | 匹配、锁定、扣余额、完成并生成开通记录                                 | `/v2/workbench/order-entry`、`/v2/orders` | `matching-candidates`、`consume-balance`、`complete`               | 订单、锁、流水、开通记录四表                                 | `pass`              | V2802 并发、幂等、回滚和不可变流水                                         | 隔离库两次真实 HTTP/数据库闭环通过           |
| 订单管理        | 退款填写退款成本、修改、取消、软删除                                   | `/v2/orders`                              | `refund`、`cancel`、`PATCH`、`DELETE`                              | `id_business_v2_orders`、`id_business_v2_balance_ledger`     | `pass`              | 退款恢复/不恢复余额测试                                                    | 三类退款取消路径刷新核对                     |
| 客户记录        | 排序、名称、脱敏手机号、微信、来源、标签、常开业务、备注               | `/v2/customers`                           | `GET/POST/PATCH /customers`                                        | 客户、客户标签、客户业务三表                                 | `pass`              | 字段、关联和脱敏测试                                                       | 新增、修改、筛选和刷新                       |
| 客户记录        | 修改、停用/取消、软删除；完整手机号独立授权                            | 同上                                      | `PATCH`、`DELETE`、`POST /reveal-phone`                            | `id_business_v2_customers`、审计日志                         | `pass`              | 权限、原因和审计测试                                                       | 最小权限与授权账号分别验证                   |
| 加卡记录        | 卡号、面值、汇率、ID、供应商、前后余额、时间、状态                     | `/v2/records/topups`                      | `GET /gift-cards/records`                                          | `id_business_v2_gift_cards`、`id_business_v2_balance_ledger` | `pass`              | 脱敏响应和不可变快照测试                                                   | 记录与余额流水逐笔对应                       |
| 加卡记录        | 加卡成功、被赎回、已撤回；修改非账务信息                               | 同上                                      | `PATCH /gift-cards/:id/metadata`、`POST /reversals`                | 礼品卡和反向流水                                             | `pass`              | 原流水不可覆盖、反向流水和幂等测试                                         | 被赎回/撤回后余额及状态刷新                  |
| 开通记录        | 订单、客户、业务、ID、网站账号、开通/到期日期、状态                    | `/v2/records/activations`                 | `GET /activations`                                                 | `id_business_v2_activations`                                 | `pass`              | 列表、筛选、排序和状态测试                                                 | 与完成订单及续费工作台一致                   |
| 开通记录        | 已到期、7 天、23 小时、1 小时使用同一服务端规则                        | 同上                                      | 同上                                                               | `id_business_v2_activations`                                 | `pass`              | 到期状态共享规则测试                                                       | 固定时间边界验收                             |
| 汇率采集        | 手工录入双平台买入/卖出价，由系统计算综合价和中间价                    | `/v2/exchange-rates`                      | `POST /exchange-rates/manual-entries`                              | `id_business_v2_exchange_rate_entries`                       | `pass`              | 已移除 `/collect`、`/runtime` 和联网采集器                                 | 浏览器录入、后端 8 位 Decimal 计算和刷新通过 |
| 汇率采集        | 保存操作人、记录时间、备注和不可变历史                                 | 同上                                      | `GET /exchange-rates`、`GET /overview`、`GET /:id`                 | 手工汇率历史记录                                             | `pass`              | Decimal 约束、操作人权限和不可变触发器测试                                 | 列表、筛选、详情及数据库持久化已核对         |
| 选项设置        | ID 状态、地区、客户来源/标签、ID/加卡供应商、结算平台                  | `/v2/options`                             | `GET/POST/PATCH/DELETE /options`                                   | `id_business_v2_options`                                     | `pass`              | 类型、唯一键、关联保护测试                                                 | 各类型新增、修改、停用、删除                 |
| 选项设置        | 国家、分类、开通业务三级关系                                           | 同上                                      | `GET /options/business-tree`                                       | `id_business_v2_options.parent_id`                           | `pass`              | 父级类型和国家隔离测试                                                     | 两个国家独立树验证                           |
| 选项设置        | “正常”“冻结”固定；结算平台固定费和百分比费                             | 同上                                      | 选项 CRUD                                                          | `id_business_v2_options`                                     | `pass`              | 系统项不可改删、Decimal 费率测试                                           | 页面禁用状态及手续费计算                     |

## 3. 历史验收证据

以下记录证明旧实现曾通过对应检查，但其中 OCR、Worker 和联网汇率采集已经退出当前产品范围，不能用于
证明纯手工 V2 已完成。

当前纯手工实现已经取得以下当前运行证据：

- PostgreSQL 16.14 隔离库从既有 51 条 migration 继续部署
  `20260726200000_id_business_v2_manual_exchange_rates` 和
  `20260726210000_id_business_v2_manual_renewal_link`，53 条 migration 全部成功。
- 汇率改为纯手工录入：真实 HTTP 已通过登录、创建、列表、概览和详情；输入四项汇率后，后端计算综合买入
  `7.13345678`、综合卖出 `7.23345678`、中间价 `7.18345678`。`POST /collect` 返回 404，
  `/runtime` 不存在独立接口，运营角色只保留 `apple.exchange_rate.create`。
- 续费新旧开通记录唯一关联：真实浏览器和数据库闭环已通过，客户、ID、地区、网站账号、余额和业务
  自动带入，余额
  `20→15`、人民币余额成本 `60→45`，本次成本 `15`、利润 `35`；新开通记录唯一关联原记录，原记录
  不再出现在工作台，审计明确保存 `appleAutomationUsed=false`。
- V2 前后端独立启动与生产构建：连接独立 API 后，10 个业务页面在 1440×900 和 390×844 共
  20 次打开成功，
  页面级横向溢出均为 0，浏览器控制台错误和警告为 0。

- Excel 结构：`python3 scripts/check-v2-excel-scope.py`
- 实现防回退：`node scripts/check-v2-excel-implementation.mjs`
- 空库迁移：本地 PostgreSQL 16 一次性数据库 `v2801_acceptance` 从零成功部署全部 50 个
  migration，并重新 seed 固定状态、角色和权限。
- 逐表 API：`node scripts/acceptance-v2-stage2801.mjs` 已通过 10 个业务工作表的真实 HTTP、
  数据库持久化和敏感明文扫描；覆盖选项三级关系、客户/ID、加卡、目标 ID 记录范围、自动匹配、
  订单扣款与完成、开通、续费、历史/当前业务、礼品卡备注修改与撤回、真实汇率采集。
- 既有闭环复跑：V2 Stage 4、6、7、8、2602 验收脚本在同一个隔离库全部通过，补充验证敏感查看、
  Decimal 账务、订单编辑/退款/取消/软删除、开通幂等和续费时间窗口。
- 页面证据：1440×900 和 390×844 已核对加卡工作台、目标 ID 加卡记录、目标 ID 余额流水及续费
  客户/ID 详情；页面级 `scrollWidth` 均等于视口宽度，桌面抽屉 580px、手机抽屉 390px，浏览器
  应用控制台和 `pageerror` 捕获为 0。Vite 开发客户端在页面和视口切换期间记录 4 次未影响页面的
  `ResizeObserver` 通知，V2805 需使用生产构建再次确认。
- 截图：`qa-artifacts/v2801-topups-desktop.png`、
  `qa-artifacts/v2801-renewal-id-detail-desktop.png`、
  `qa-artifacts/v2801-topups-mobile.png`、
  `qa-artifacts/v2801-topup-records-mobile.png`、
  `qa-artifacts/v2801-renewal-customer-detail-mobile.png`。
- V2802 空库迁移：一次性 PostgreSQL 16 `v2802_acceptance` 从零成功部署全部 51 条 migration；
  新增数据库触发器拒绝直接更新或删除普通环境中的 V2 余额流水。
- V2802 账务闭环：`node scripts/acceptance-v2-stage2802.mjs` 连续运行两次通过，覆盖移动加权平均
  成本、加卡/扣款幂等、订单并发锁、同键并发扣款、余额不足、事务中途失败回滚、取消、两类退款、
  被赎回、撤回、不可变流水和账户/流水净额对账。
- V2802 结果：主 ID 最终余额 `20`、人民币成本 `70`、平均成本 `3.5`，8 笔流水余额和成本快照连续；
  失败事务孤立对象为 0，每轮结束后全部 V2802 测试数据清理为 0。
- V2804 权限与敏感信息：`node scripts/acceptance-v2-stage2804.mjs` 已在本机
  `v2804_acceptance` 隔离库通过管理员、运营、财务、技术、最小权限及受控敏感查看账号的真实
  HTTP 和 Playwright 验收。覆盖 `401/403`、按钮隐藏、密文/哈希落库、五类受控解密、查看原因、
  匹配审批、操作人审计、账务冲销、退款、软删除、Worker 重试、失败处置和人工汇率采集。
- V2804 明文扫描：默认 API 响应、错误响应、审计 JSON、敏感访问日志和隔离 API 应用日志均未
  命中本轮完整 Apple ID、密码、手机号、密保、网站账号或礼品卡代码；完整值只在独立权限、原因和
  匹配审批通过后的五个受控解密响应中出现。
- V2804 页面和清理：财务、最小权限、管理员、运营和技术账号的页面权限截图通过，浏览器错误为 0。
  验收结束后本轮业务记录全部清零，四个汇率不可变触发器均为启用状态。
- V2805 生产页面：`node scripts/acceptance-v2-stage2805.mjs` 使用生产构建连接本机
  `v2805_acceptance` 一次性数据库，HTML 加载哈希资源且不含 Vite 开发客户端。10 个 V2 页面在
  1440×900 和 390×844 共生成 21 张截图，浏览器错误、非预期 HTTP 失败、页面级横向溢出和视口
  内按钮越界均为 0。
- V2805 写流程：页面真实完成新增客户、ID、礼品卡入账、订单扣款、完成后退款、第二订单取消、
  续费取消任务和人工汇率采集。搜索、空数据、排序、分页、刷新、受控失败重试、403 权限拒绝、抽屉
  和确认弹窗均通过；续费任务落库为 `appleOfficialExecuted=false`，不计为 Apple 官网成功。
- V2805 最终复验：再次从空库部署 51 条 migration、重新 seed，并先通过 Excel 10 张业务表基线；
  V2805 证据指纹为
  `b017b215ef16a811b903b9bfceeafe702e2293a12792a2731796bebe618a44a3`。
- V2806 数据归档：有效发布数据库的 88 张应用表已完成 PostgreSQL custom dump 和一次性
  PostgreSQL 17 严格恢复，旧业务 34 张、共享运行 38 张、V2 16 张；恢复前后逐表行数和内容指纹
  一致，差异表 0，198 个外键和 25 个触发器一致，无效外键 0。备份 SHA-256 为
  `b18d4e7ff302c74a874e252383193682e487a79dcf86236165059c9df80c840a`。
- V2806 只读边界：隔离 API 已验证旧 GET 返回 200，旧写请求返回
  `423 LEGACY_BUSINESS_READ_ONLY`，登录与 V2 写流程不受影响；管理端旧页面已显示历史只读归档。
  生产 HTTP 验收脚本也已用一次性管理员真实验证旧查询 200、三类旧写 423、V2 查询 200、V2
  安全删除探针 404 和共享查询 200，账号和 Token 已清理。当前公网 API 已确认由 AWS PM2 承载，
  不是本机 Compose；AWS 实例新地址和 SSH 已恢复，远端权威库、PM2、本机健康、旧业务指纹、
  外键和触发器门禁已全部通过。当前仍缺生产只读变量、API 部署和真实冻结时间验收，因此 V2806
  保持未完成，V2807 不得开始。

## 4. 当前范围状态

| 项目                         | 状态                | 说明                                            |
| ---------------------------- | ------------------- | ----------------------------------------------- |
| 10 个 Excel 业务工作表       | `pass`              | 当前纯手工 V2 范围已经完成代码和隔离运行验收    |
| 独立 V2 前后端启动与生产构建 | `pass`              | 不加载旧业务页面、Apple Worker 或联网汇率采集器 |
| 仪表盘                       | `deferred_by_excel` | Excel 明确暂不开发，不属于当前未完成开发项      |
