# ID 业务管理系统 V2 架构边界

> 当前有效边界：V2 的 Apple、订单、续费和加卡操作保持手工业务台账，不注册 OCR、Apple Worker
> 或验证码接力。汇率模块是唯一允许联网和后台调度的自动化能力。

## 1. 隔离原则

V2 不是旧业务模块的换皮页面。第一阶段使用独立命名空间：

- 前端路由：`/v2`
- 前端代码：`apps/admin/src/v2`
- 后端接口：`/api/id-business-v2`
- 后端代码：`apps/api/src/id-business-v2`
- 任务清单：`docs/V2_TASKS.md`

第一阶段允许复用的公共能力：

- 登录和 JWT 会话
- 员工角色权限
- 操作日志和敏感访问日志
- 附件上传基础设施
- 统一 API 响应和错误处理

禁止直接依赖的旧业务能力：

- 旧 Apple ID 页面和旧业务 Service
- 旧兑换码业务
- 旧自动化任务台账
- 旧数据中心、平台授权、通知和运维页面
- 旧业务表中的状态与结果作为 V2 成功依据

## 2. 后端模块边界

后续阶段按业务能力拆分，不按 Excel 工作表机械建表：

| 模块                | 责任                                                   |
| ------------------- | ------------------------------------------------------ |
| `v2-options`        | 状态、来源、标签、国家/分类/业务设置、供应商、结算平台 |
| `v2-customers`      | 客户资料、来源、标签、常开业务                         |
| `v2-accounts`       | ID 资料、敏感信息、状态、国家、购买成本                |
| `v2-balance-ledger` | 余额、人民币成本、移动加权平均成本、不可变流水         |
| `v2-gift-cards`     | 手工加卡确认、被赎回、撤回                             |
| `v2-orders`         | 订单、自动匹配、锁定、成本、利润、退款、取消           |
| `v2-activations`    | 开通记录、到期时间、当前业务                           |
| `v2-renewals`       | 续费工作台、资料带入、手工订单和到期状态               |
| `v2-exchange-rates` | 双平台真实采集、定时设置、Decimal 计算、自动/人工隔离  |

模块只能通过明确的 Service 接口协作，不能跨模块直接修改对方的数据表。

### 2.1 后端公开接口

每个 `apps/api/src/id-business-v2/<domain>` 业务域必须提供 `public-api.ts`。其他业务域只能从该文件
导入 Module、Service 和公开类型，禁止引用对方目录中的具体实现文件。业务域之间不允许形成循环依赖。

大型 Service 按“编排、查询、校验/计算、持久化”职责逐步拆分。新 Service 默认不超过 600 行；
现有超限文件使用只减不增的行数预算，拆分后必须同步收紧预算。

## 3. 数据一致性原则

- 所有金额、余额、成本和汇率使用 Decimal。
- 余额变化必须写不可变流水。
- 加卡、消费、退款、撤回和被赎回使用事务。
- 删除业务记录默认软删除。
- 自动匹配必须使用数据库锁或等价并发控制。
- 外部请求必须保存执行时间、状态、错误和证据引用。
- 敏感信息必须加密，日志禁止输出明文。

## 4. 外部执行真实性标准

当前 V2 只有汇率采集会执行外部请求；Apple、订单、续费和加卡仍不执行外部动作。

以下情况才能标记成功：

1. 纯系统动作：数据库事务已经提交，并能从业务记录和流水复核。
2. 外部动作：真实执行器完成请求，并保存平台结果或页面证据。
3. OCR：用户确认识别结果后，数据库事务已经提交。

以下情况不能标记成功：

- 只创建任务或排队。
- Worker 没有运行。
- 外部网站需要验证码或重新登录。
- 使用系统旧状态、缓存或手工台账冒充实时结果。
- 接口没有返回真实业务结果。

失败状态必须保留错误原因；需要人工处理时显示人工处理，不允许改名为自动完成。

## 5. 第一阶段交付

- Excel 范围固化为 `V2_PRODUCT_SCOPE.md`。
- V2 独立任务清单。
- V2 独立后端 Scope API。
- V2 独立前端入口和布局。
- 默认登录落点切换到 `/v2`。
- 不创建业务表，不迁移旧业务数据。

## 6. 第二阶段页面框架

第二阶段只建立可独立验收的页面结构，不提前伪造后续业务能力：

- 10 个 Excel 业务模块使用统一清单生成导航和路由。
- 工作台包含续费操作、订单录入和加卡三个页签。
- 列表页统一使用筛选栏、表格、分页和空状态。
- 表单动作统一使用抽屉和确认弹窗组件。
- 页面状态统一覆盖加载、空数据、错误和权限不足。
- 桌面端使用固定侧栏，移动端使用可关闭导航抽屉。
- 未接入真实接口的控件保持禁用，并明确显示所需开发阶段。
- 仪表盘继续暂缓，不增加 Excel 范围之外的入口。

V2 路由页面的加载状态、缓存命中、后台刷新、失败保留、空状态和局部操作必须遵守
[`V2_LOADING_STANDARD.md`](./V2_LOADING_STANDARD.md)。新增页面必须使用 `V2AsyncRegion`、
显式内容形状骨架、`useV2ModuleQuery` 和模块级 `loadingTier`，并通过
`npm run check:v2-loading-standard`；读取刷新只允许区域顶部单一进度反馈，不允许重新引入页面
专用骨架、浮动刷新卡片、遮罩、`v-loading` 或全路由 KeepAlive。

路由代码只在悬停、键盘聚焦或确认点击等明确意图下预取；预取不调用业务 API，并在省流量、2G、
离线或后台标签页中停用。Chunk 首次启动失败按构建版本最多自动刷新一次，稳定页面错误交给 Router
保留当前内容，用户明确重试后重载目标地址以清除失败模块记录。性能时间线明确拆分应用挂载、鉴权
结束、路由代码就绪和业务数据就绪；
`afterEach` 不再冒充页面数据已返回。

### 6.1 前端 feature 结构

每个路由业务页面归属 `apps/admin/src/v2/features/<feature>`，至少包含：

```text
<feature>/
├── manifest.ts
├── api.ts
├── contracts.ts
└── V2...View.vue
```

- `manifest.ts` 是标题、路由、权限、加载等级、筛选和表格字段的唯一注册入口。
- `registry.ts` 统一生成导航和路由，禁止在不同文件重复维护模块清单。
- 页面只从当前 feature 的 `api.ts` 和 `contracts.ts` 读取业务客户端与类型。
- 仅属于一个 feature 的抽屉、弹窗和子组件放在该 feature 的 `components/`。
- 新页面默认不超过 500 行；现有超限页面使用只减不增的行数预算。
- 新增或调整模块必须通过 `npm run check:v2-module-architecture` 和前端 Vitest。

## 7. 第三阶段选项设置

第三阶段将选项设置从页面框架升级为独立、真实的 V2 业务能力：

- 数据表：`id_business_v2_options`
- Prisma 模型：`IdBusinessV2Option`
- 后端接口：`/api/id-business-v2/options`
- 前端页面：`/v2/options`
- 管理权限：`data.dictionary.manage`

选项类型以合并后的 V2 主数据为准：

- ID 状态
- 客户来源、客户标签
- 国家及默认货币、全局业务分类、按国家配置的开通业务
- ID 供应商、加卡供应商
- 结算平台

业务分类是全局选项，不设置上级国家。开通业务同时引用一个国家和一个全局业务分类，并使用 Decimal
保存业务金额；业务货币由国家的三位默认货币代码派生，不在业务记录中重复保存。读取业务树时按
“国家 -> 全局分类 -> 该国家开通业务”组装。结算平台的固定手续费和百分比手续费继续使用 Decimal，
其他选项不接受手续费字段。

“正常”和“冻结”由迁移创建为系统状态，不能修改或删除。普通选项支持真实新增、修改、启停、排序、分页和软删除；所有写操作记录操作日志。父级仍有子项时不能删除，父级仍有启用子项时不能停用。

第三阶段不导入旧业务选项表，也不把旧系统状态作为 V2 数据来源。

## 8. 第四阶段 ID 和客户资料

第四阶段新增独立的 V2 客户与 ID 资料能力，不读取或写入旧业务表：

- 数据表：`id_business_v2_customers`、`id_business_v2_customer_tags`、`id_business_v2_customer_services`、`id_business_v2_accounts`
- 客户接口：`/api/id-business-v2/customers`
- ID 接口：`/api/id-business-v2/accounts`
- 前端页面：`/v2/customers`、`/v2/accounts`

客户资料支持来源、标签、常开业务、状态、备注、筛选、排序、分页和软删除。客户手机号加密保存，列表只返回脱敏值；查看完整手机号必须具备权限、填写原因，并写敏感访问日志和操作日志。

ID 资料支持国家、ID 状态、供应商、购买成本、记录状态、筛选、排序、分页和软删除。ID 国家直接引用
`country` 选项 UUID，与订单、开通记录和续费共用同一主数据。ID 账号、密码、手机号和密保加密保存；
列表只返回脱敏值或“已保存”状态，按字段权限查看明文时必须填写原因并写审计。Apple ID 使用密钥哈希
做唯一性约束，不使用明文唯一索引。

本阶段只建立余额快照字段，不开放余额和人民币成本的人工编辑。新建 ID 的当前余额和余额人民币成本固定为零；真实加卡、消费、撤回、被赎回和移动加权平均成本必须由第五阶段不可变流水和数据库事务更新。购买成本是资料字段，可以独立维护，但不冒充余额成本。

第四阶段数据库迁移：

```bash
npm run prisma:migrate:deploy
```

第四阶段可重复验收：

```bash
npm run acceptance:v2-stage4
```

验收脚本默认拒绝本地 API 连接远程数据库。只有已确认远程数据库允许写入并清理随机 QA 数据时，才可显式设置 `ACCEPTANCE_ALLOW_REMOTE_DATABASE=1`。

## 9. 第五阶段账务底座

第五阶段先建立独立 V2 账务底座，不复用旧系统的充值、消费或自动化任务表：

- 礼品卡记录：`id_business_v2_gift_cards`
- 不可变余额流水：`id_business_v2_balance_ledger`
- Prisma 模型：`IdBusinessV2GiftCard`、`IdBusinessV2BalanceLedger`
- 数据库迁移：`20260726080000_id_business_v2_balances_gift_cards`

礼品卡记录保存目标 ID、加卡供应商、图片附件引用、面值、卡片汇率、人民币成本和状态。
完整礼品卡号只保存 AES-GCM 密文；哈希字段具有唯一索引，用于从数据库层阻止重复加卡；
列表只允许使用脱敏值和末尾字符，不读取密文作为普通展示字段。

余额流水只允许追加，不设置 `updatedAt` 或 `deletedAt`。每笔流水完整保存：

- 余额变动金额和人民币成本金额
- 余额、人民币总成本和平均成本的变动前后快照
- 入账或扣减方向
- 礼品卡业务引用
- 幂等键、操作人和创建时间

加卡成功使用 `gift_card_credit` 流水；被赎回和撤回分别使用
`gift_card_redeemed`、`gift_card_withdrawal` 反向流水。反向流水必须引用原入账流水，
且该引用具有唯一索引，因此同一笔入账最多只能反向一次。数据库检查约束还会拒绝负余额快照、
负人民币成本、非正数面值和汇率，以及入账/反向类型与方向不一致的数据。

V2401 只建立数据结构和约束，不提供加卡成功接口，也不会通过直接写账户余额伪造入账。
移动加权平均成本、OCR 候选识别、确认入账事务和反向流水服务分别在 V2402、V2404、V2405、V2406 实现。

### 9.1 移动加权平均成本计算器

V2402 在 `id-business-v2/balances` 内提供独立领域服务
`IdBusinessV2BalanceCalculatorService`。它只接收 V2 账户余额快照和本次变动参数，
不查询数据库、不读取旧 Apple ID 表，也不自行写入礼品卡或余额流水。

加卡计算：

```text
本次人民币成本 = 礼品卡面值 × 卡片汇率
加卡后余额 = 加卡前余额 + 礼品卡面值
加卡后人民币总成本 = 加卡前人民币总成本 + 本次人民币成本
加卡后平均成本 = 加卡后人民币总成本 ÷ 加卡后余额
```

余额扣减计算：

```text
扣减人民币成本 = 扣减余额 × 扣减前平均成本
扣减后余额 = 扣减前余额 - 扣减余额
扣减后人民币总成本 = 扣减前人民币总成本 - 扣减人民币成本
```

余额和人民币成本使用 4 位小数，卡片汇率和平均成本使用 8 位小数，所有中间值和结果都使用
`Prisma.Decimal` 及半入舍出规则。完全扣完余额时直接结转全部剩余人民币成本并将两个余额归零，
避免 Decimal(18,4) 四舍五入后残留成本。

计算器会拒绝负数、零面值、零汇率、超过允许小数位、扣减超过余额、余额为零但成本不为零，
以及超过数据库 Decimal 范围的结果。确认入账服务必须在数据库事务中读取最新账户快照、
调用计算器、写礼品卡和不可变流水并原子更新账户；仅调用计算器不能标记加卡成功。

### 9.2 礼品卡确认入账事务

V2405 提供 `POST /api/id-business-v2/gift-cards/:accountId/credits`，只允许具备
`apple.balance.topup` 权限的用户调用。图片 OCR 仍然只是候选来源，接口不会根据 OCR 结果自动
入账；卡号、面值、卡片汇率和启用的加卡供应商必须由操作人核对并二次确认。

确认入账在一个 Prisma 事务中完成：

1. 使用 `SELECT ... FOR UPDATE` 锁定目标 V2 ID，读取最新余额和人民币总成本。
2. 检查幂等键、启用的加卡供应商和礼品卡哈希唯一性。
3. 调用移动加权平均成本计算器生成变动前后快照。
4. 写入礼品卡、可选原图附件和 `gift_card_credit` 不可变流水。
5. 原子更新账户余额和人民币总成本。
6. 在事务提交前写入附件及确认入账审计，任一写入失败则整体回滚。

同一幂等键和相同业务内容重试时返回原结果，不重复写入；同一幂等键对应不同内容或同一卡号再次
提交时返回冲突。完整卡号只用于生成 AES-GCM 密文和 HMAC 哈希，接口响应、操作日志和实时事件不
包含明文卡号。可选原图在事务失败或幂等重放时删除，只有新入账成功时保留并建立附件引用。

### 9.3 礼品卡被赎回和撤回

V2406 提供只读可处理列表和真实反向处理接口：

```text
GET  /api/id-business-v2/gift-cards/:accountId/reversible
POST /api/id-business-v2/gift-cards/:giftCardId/reversals
```

只读列表要求 `apple.balance.view` 权限，只返回状态为 `credited` 且存在原
`gift_card_credit` 流水的礼品卡，并且只暴露脱敏卡号。反向处理要求
`apple.balance.adjust` 权限以及 2 至 500 字处理原因；`redeemed` 与 `withdrawn` 分别对应
`gift_card_redeemed` 和 `gift_card_withdrawal`。

每次反向处理在一个 Prisma 事务中完成：

1. 使用 `SELECT ... FOR UPDATE` 依次锁定目标 V2 ID 和礼品卡。
2. 校验幂等键、礼品卡仍为已入账、原入账流水存在且尚未反向。
3. 按执行时移动平均成本扣减礼品卡完整面值；当前余额不足时拒绝。
4. 写入引用原入账流水的不可变 debit 流水，并更新礼品卡状态。
5. 原子更新账户余额与人民币总成本，在提交前写入脱敏审计记录。

数据库唯一索引保证每笔原入账最多反向一次。重复提交相同幂等键、同一礼品卡、同一动作和同一原因
时返回已有结果，不重复扣减；幂等内容不一致、并发重复处理或状态已经变化时返回冲突。该功能不会
只更新礼品卡状态，也不允许手工把未执行的处理标记为成功。

### 9.4 加卡记录和余额变动查询

V2407 提供两个独立只读列表和一个受限修改接口：

```text
GET   /api/id-business-v2/gift-cards/records
GET   /api/id-business-v2/gift-cards/balance-ledger
PATCH /api/id-business-v2/gift-cards/:giftCardId/metadata
```

加卡记录列表读取礼品卡及其原 `gift_card_credit` 流水，展示脱敏卡号、面值、汇率、人民币成本、
目标 ID、供应商、加入前后余额、状态变动时间和反向处理证据。余额变动列表直接读取不可变流水，
展示余额、人民币成本和平均成本的变动前后快照，并保留原流水与反向流水的关联。两个接口均支持
关键词、ID、地区、供应商、状态或流水类型、日期、排序和分页，但响应不包含完整卡密、卡号哈希
和内部幂等键。

礼品卡的供应商与备注属于非账务元数据，可以通过 `metadata` 接口修改并写操作日志。该接口不接受
面值、汇率、人民币成本、状态或余额快照字段，也不更新、删除余额流水。任何账务录入错误都必须
使用 V2406 的真实反向流水撤销原影响，再按 V2405 重新确认入账，不能直接覆盖历史记录。

## 10. 第六阶段订单数据基础

V2501 建立 Stage 6 的独立数据边界，不复用旧订单、旧锁定或旧开通记录表：

| Prisma 模型                      | 数据表                          | 责任                                         |
| -------------------------------- | ------------------------------- | -------------------------------------------- |
| `IdBusinessV2Order`              | `id_business_v2_orders`         | 订单资料、金额成本、状态、开通时间和幂等身份 |
| `IdBusinessV2AccountLock`        | `id_business_v2_account_locks`  | 按业务或全局锁定 ID，并保存锁定生命周期证据  |
| `IdBusinessV2Activation`         | `id_business_v2_activations`    | 一笔完成订单对应的一条开通记录及到期状态     |
| `IdBusinessV2BalanceLedger` 扩展 | `id_business_v2_balance_ledger` | 订单余额消费及其反向流水，继续保持不可变     |

订单状态使用 `draft`、`pending`、`processing`、`completed`、`refunded`、`cancelled` 和
`failed` 枚举。锁定区分 `by_service` 与 `global` 范围，并使用 `active`、`released` 和
`expired` 生命周期。开通记录使用 `active`、`expired`、`cancelled` 和 `abnormal` 状态。

### 10.1 数据库约束

- 订单号和请求幂等键全局唯一；同一结算平台的非空平台订单号不能重复。
- 实收、平台手续费、ID 成本、消耗余额、余额成本和退款成本不能为负数。
- 客户网站账号只保存 AES-GCM 密文、HMAC 哈希和脱敏值，不建立明文列。
- 完成或退款订单必须已经匹配 ID、记录开通时间并保存服务端计算的利润。
- 退款订单必须保存退款成本；退款本身不默认恢复 Apple 余额，是否写消费撤销流水由后续退款事务按真实业务结果决定。
- 活动锁使用 PostgreSQL 部分唯一索引阻止同一 ID 的重复全局锁、同一 ID/业务的重复业务锁，以及同一订单的重复活动锁。
- 锁定范围、到期时间和结束状态必须互相一致；开通到期时间必须晚于开通时间。
- 订单消费流水必须关联订单且为 debit；消费撤销必须关联原流水且为 credit。
- 一笔订单最多对应一条开通记录，所有外键均指向 V2 客户、ID、选项和订单表。

### 10.2 后续事务边界

V2501 不提供订单写接口，也不在页面展示模拟订单。V2502 至 V2508 必须在上述数据结构上继续实现：

1. 订单管理和录入只接受金额输入，不接受前端提交最终利润。
2. 自动匹配必须校验国家、ID 状态、余额和活动锁。
3. 锁定、订单状态变化、余额扣减、不可变流水、利润快照和开通记录必须在同一数据库事务内提交。
4. 并发冲突、余额不足、退款证据缺失或事务回滚必须返回失败，不能只改订单状态冒充成功。

V2501 迁移文件按 PostgreSQL 提交边界拆分：

```text
apps/api/prisma/migrations/20260726105000_id_business_v2_order_ledger_types/migration.sql
apps/api/prisma/migrations/20260726110000_id_business_v2_orders_locks_activations/migration.sql
```

第一条迁移只增加 `order_consumption` 和 `order_consumption_reversal` 枚举值并先提交，第二条迁移
再创建订单、锁定、开通记录表及引用新枚举值的流水约束。禁止把两部分重新合并到同一 PostgreSQL
迁移事务，否则会触发 `55P04`。

生产部署时由发布流程执行：

```bash
npm run prisma:migrate:deploy
```

### 10.3 订单只读管理

V2502 将订单管理升级为真实只读能力：

```text
GET /api/id-business-v2/orders
GET /api/id-business-v2/orders/:id
```

接口要求 `apple.order.view` 权限，只查询 `id_business_v2_orders` 及其 V2 客户、业务、ID 和结算
平台关系，不读取旧订单表。列表支持关键词、客户、业务、使用 ID、结算平台、状态、开通日期、排序
和分页；关键词可以匹配订单号、平台订单号、关系名称、脱敏账号，以及通过 HMAC 哈希精确匹配客户
网站账号。

响应中的 Decimal 统一序列化为字符串。客户网站账号只返回 `maskedWebsiteAccount` 和是否已保存，
Apple ID 只返回 `appleIdMasked`；密文、哈希、幂等键和敏感明文不进入 API 响应。前端
`/v2/orders` 使用该接口展示 Excel 订单字段和只读详情，并提供桌面表格与移动列表。

V2502 没有订单写接口。新增订单、自动匹配、锁定、余额扣减、利润计算、退款、取消、修改、删除和
开通记录仍必须分别通过 V2503 至 V2508 完成，当前页面不显示对应操作按钮。

### 10.4 订单候选 ID 匹配

V2503 提供只读候选匹配接口：

```text
GET /api/id-business-v2/orders/matching-candidates
```

接口要求 `apple.order.create` 权限，并要求提交启用的 `serviceOptionId` 和最多 4 位小数且大于 0 的
`balanceAmount`。后端从开通业务直接绑定的国家确定订单国家，并验证其全局业务分类、业务金额和国家
默认货币，不接受前端提交一个与业务无关的国家作为匹配依据。

ID 资料与开通业务直接引用同一个 `country` UUID。候选匹配只比较
`account.countryOptionId === service.countryOptionId`，不再查询地区选项或比较国家名称；因此国家改名
不会破坏既有匹配关系。候选 ID 必须同时满足：

1. 资料未删除且资料状态为 `active`。
2. ID 国家 UUID 与业务所属国家 UUID 完全相同。
3. ID 状态选项是启用的系统固定 `normal`。
4. 当前余额大于等于本次消耗余额。
5. 不存在尚未到期的活动全局锁，也不存在当前业务的尚未到期活动业务锁。

候选按人工排序、余额从小到大、更新时间和 ID 稳定排序，返回第一个建议候选和最多 50 条脱敏候选。
响应同时返回国家内有效 ID、正常状态、余额足够和最终可用的逐级数量，空结果可以区分是状态、余额
还是锁定条件造成。响应不包含 Apple ID 密文、哈希、密码或锁令牌。

该接口只查询候选，不创建订单、不写锁、不修改余额、不写余额流水，也不把“找到候选”标记成订单
成功。数据库并发锁定和候选复核由 V2504 在写事务中完成，V2503 的只读结果不能作为最终占用证据。

### 10.5 订单并发锁定和重复消费保护

V2504 在 `IdBusinessV2OrderLockService` 中提供订单写事务必须复用的领域能力，不单独开放一个可以绕过
订单录入的“手工锁定成功”接口：

1. `reserveAccountForOrderInTransaction` 先对订单执行 `SELECT ... FOR UPDATE`，再对目标 V2 ID
   执行 `SELECT ... FOR UPDATE OF account`，所有竞争同一订单或同一 ID 的请求在数据库中串行处理。
2. 持有行锁后重新校验订单状态、业务国家 UUID、ID 国家 UUID、固定 `normal` 状态和最新余额；V2503 的只读
   候选结果只用于展示，不能代替本次事务复核。
3. 已到期但仍标为 `active` 的锁会在同一事务中改为 `expired`，保存 `endedAt`、结束原因、操作人和
   audit log，避免过期记录继续占用 PostgreSQL 部分唯一索引。
4. `by_service` 锁会阻止同一 ID 的全局锁和同业务锁，但允许不同业务分别占用；`global` 锁会阻止
   该 ID 的任何其他活动锁。
5. 完全相同的同订单活动锁请求返回 `idempotentReplay=true`；账号、范围、业务、到期时间或原因不同
   时拒绝覆盖。创建时仍由数据库三个活动锁唯一索引兜底，`P2002` 会转换为明确并发冲突。
6. 锁创建后在同一事务中把订单绑定到目标 ID 并写 audit log；响应只返回锁摘要，不返回内部
   `lockToken`。
7. `releaseOrderLockInTransaction` 把活动锁改为 `released`；执行时已经过期则改为 `expired`，两种
   结果都保留结束时间、原因和 audit log。

订单扣款必须先在同一个写事务中调用 `prepareOrderConsumptionInTransaction`。该方法先锁订单行，
再按 `(orderId, order_consumption)` 查询不可变流水：

- 同一订单已有消费流水且幂等键相同，返回原流水作为幂等重放，不要求历史订单仍持有活动锁。
- 同一订单已有消费流水但幂等键不同，直接拒绝重复扣款。
- 尚未消费时，只有 `pending` 或 `processing` 订单、已绑定 ID、最新国家/状态/余额仍合格且订单仍
  持有有效活动锁，才返回本事务可用的账户快照。

调用方必须在该方法返回后、当前事务提交前完成余额扣减、不可变流水和订单状态写入。不能先调用保护
方法并提交，再在第二个事务里扣款。数据库的 `id_business_v2_balance_ledger_order_id_entry_type_key`
和流水全局幂等键继续作为最终重复写入防线。

### 10.6 订单录入事务

V2505 提供真实订单录入接口，但仍保持与 V2506、V2508 的能力边界：

1. 录入页从 V2 客户、国家三级业务树和结算平台读取启用资料；客户选择、业务选择和手续费规则不读取
   旧系统表。
2. 页面先调用 V2503 候选接口，并按业务所属国家 UUID 展示脱敏候选；建议候选只是页面默认值，
   不能代替写事务复核。
3. `IdBusinessV2OrderEntryService` 在一个 Prisma 事务中创建 `pending` 订单，再调用
   `reserveAccountForOrderInTransaction` 重新锁订单和 ID、复核国家/状态/余额/冲突并写活动锁。锁失败
   时整笔订单创建回滚。
4. 平台手续费由服务端读取结算平台 Decimal 固定手续费和百分比手续费，并按
   `固定手续费 + 实收金额 × 百分比 ÷ 100` 保存 4 位小数快照；前端显示值只作预览。
5. 客户网站账号只保存 AES-GCM 密文、HMAC 哈希和脱敏值。响应、审计和候选列表不返回网站账号明文、
   内部幂等键或锁令牌。
6. 请求幂等键全局唯一。完全相同的重试返回原订单和原锁摘要，不重新创建或锁定；相同幂等键内容不同、
   同平台订单号重复或并发唯一冲突返回明确失败。
7. 新订单只写 `pending`、输入金额、计划开通/到期时间、服务端手续费快照和活动锁。V2505 不扣 ID
   余额、不写余额流水、不写余额成本/利润、不创建开通记录，也不把锁定成功显示为开通完成。

锁到期时间使用订单录入的到期时间，默认锁范围为 `by_service`。V2506 必须复用当前订单和活动锁，在
同一事务中完成真实余额扣减和利润计算；V2508 再在完成事务中生成一单一条开通记录。

### 10.7 订单余额扣减和利润事务

V2506 提供真实写接口：

```text
POST /api/id-business-v2/orders/:id/consume-balance
```

接口要求 `apple.order.create` 权限和 8 至 100 位客户端幂等键。`IdBusinessV2OrderConsumptionService`
在一个 Prisma 事务中调用 V2504 的消费保护，随后完成：

1. 根据锁定后的 ID 最新余额与人民币总成本计算扣减前移动平均成本。
2. 扣减订单的 `balanceAmount`，写 `order_consumption` debit 不可变流水并原子更新 ID 余额和余额成本。
3. 把 ID 的 `purchaseCost` 保存到订单 `accountCostAmount` 作为资产成本快照，不在同一个 ID 的每笔
   订阅订单中重复计费。
4. 按 `实收金额 - 平台手续费 - 本次余额成本 - 已有退款成本` 计算利润，允许保存真实负利润。
5. 将订单更新为 `processing` 并写 audit log，不创建开通记录，也不提前标记 `completed`。

同一订单和同一完整幂等键只返回原消费流水，不再次扣余额；同一订单换用新幂等键重复扣款、余额不足、
活动锁失效、国家或状态变化、流水与订单证据不一致、Decimal 溢出和数据库唯一冲突都会明确失败。录入
页在订单创建后立即调用该接口；创建成功但扣款失败时保留原订单和幂等键供重试，订单管理页也只对
`pending` 订单提供真实扣减入口。

V2506 完成后订单仍是 `processing`。V2508 必须在最终完成事务中验证已有 `order_consumption` 流水，
创建一单一条开通记录并更新订单完成状态；缺少真实扣款证据时不能完成订单。

### 10.8 订单生命周期事务

V2507 由 `IdBusinessV2OrderLifecycleService` 统一承接修改、退款、取消和软删除，不允许页面直接提交
订单状态或利润。所有写操作先使用 PostgreSQL `FOR UPDATE` 锁定订单；需要恢复余额时再锁定目标
V2 ID，并在一个 Prisma 事务中提交余额、不可变流水、订单、锁生命周期和审计记录。

修改使用 `expectedUpdatedAt` 乐观版本检查。`draft`、`pending` 可修改客户、业务、ID、消耗余额和
锁范围；这些字段变化时原活动锁先释放，再调用 V2504 的锁服务按新数据重新校验和占用。存在消费、
开通记录或状态已推进后，核心业务字段不能修改，只允许修正财务及元数据；服务端重新读取结算平台
费率并计算手续费和利润。已扣款订单调整到期时间时只更新现有锁到期时间，不重复预留或扣款。

取消分为两个真实分支：

1. 尚未扣款时只释放活动锁，订单进入 `cancelled`，不创建余额流水。
2. 已有 `order_consumption` 且没有开通记录时，按原流水的 `balanceAmount` 和 `costAmount` 创建唯一
   `order_consumption_reversal`，精确恢复余额和人民币成本，再取消订单。

退款默认不恢复 Apple 余额。`refundCostAmount` 作为必填真实成本进入利润公式；只有调用方明确传入
`restoreBalance=true` 且订单没有开通记录时才创建消费反向流水。存在开通记录时自动恢复会被拒绝，
因为 Apple 官网实际消费结果不能由系统订单状态推断。

反向流水同时保存 `reversalOfEntryId`、完整前后余额与成本快照和内部幂等键。数据库
`(orderId, entryType)` 唯一约束和原流水唯一反向约束阻止并发重复恢复；相同请求重试返回原结果，
不同幂等键争用同一反向流水时返回冲突。

软删除只允许 `refunded`、`cancelled`、`failed`，只写订单 `deletedAt`。余额流水、订单成本、退款
证据、锁历史和审计记录全部保留；V2 不提供物理删除这些账务证据的业务接口。所有生命周期审计只
记录脱敏网站账号及金额快照，不记录网站账号明文、密码、锁令牌或客户端幂等键。

### 10.9 订单完成与开通记录

V2508 的唯一开通记录写入口是订单完成事务：

```text
POST /api/id-business-v2/orders/:id/complete
```

接口要求 `apple.order.update` 权限。`IdBusinessV2OrderCompletionService` 使用订单行锁串行处理并发
请求，并在任何写入前校验：

1. 订单存在、未软删除且处于 `processing`，或属于证据完全一致的 `completed` 幂等重放。
2. 订单已有绑定 ID、开通时间和服务端利润。
3. 唯一 `order_consumption` 流水存在，方向为 debit，订单、ID、余额和成本与订单快照完全一致。
4. 不存在 `order_consumption_reversal`；消费已经撤销时不能生成开通记录。
5. 已有开通记录时，订单、客户、ID、业务、开通时间和到期时间必须全部一致，否则转人工核对。

首次完成在一个 Prisma 事务中创建 `IdBusinessV2Activation`、更新订单为 `completed` 并写
`id_business_v2.order.complete` 审计。数据库的开通记录订单唯一索引作为最终并发防线；一致的重复
请求返回原记录，不能创建第二条。开通记录不提供通用创建、修改状态或“人工标记成功”接口，避免页面
绕过订单和扣款证据。

开通记录读接口为：

```text
GET /api/id-business-v2/activations
GET /api/id-business-v2/activations/:id
```

接口要求 `apple.activation.view` 权限，只返回脱敏网站账号和 Apple ID。列表支持表格要求的关键词、
到期状态、开通/到期日期、客户、业务、ID、排序和分页。
`IdBusinessV2ActivationStatusService` 以服务端时间计算 `due_within_1_hour`、
`due_within_23_hours`、`due_within_7_days`、`expired` 和 `active`，并优先保留 `cancelled`、
`abnormal` 等明确状态。V2601 必须复用该服务接入续费工作台和后续状态处理；本阶段没有提前声明续费
工作台完成。

## 11. 第七阶段续费工作台

### 11.1 到期状态统一计算

V2601 继续使用 `IdBusinessV2ActivationStatusService` 作为开通记录和续费工作台唯一的到期状态
规则源，不在前端或续费模块复制一套时间判断。所有记录使用同一个服务端 `evaluatedAt`，区间按照
下列顺序互斥：

```text
dueAt <= evaluatedAt                         -> expired
evaluatedAt < dueAt <= evaluatedAt + 1h      -> due_within_1_hour
evaluatedAt + 1h < dueAt <= evaluatedAt + 23h -> due_within_23_hours
evaluatedAt + 23h < dueAt <= evaluatedAt + 7d -> due_within_7_days
evaluatedAt + 7d < dueAt 或 dueAt 为空        -> active
```

持久化的 `cancelled`、`abnormal` 和 `expired` 优先于时间推导。状态服务同时输出数据库查询窗口，
列表筛选必须使用该窗口，不能用相互重叠的“从现在开始”范围导致筛选结果与每行显示状态不一致。

V2601 只完成领域计算与查询契约，不新增续费列表、充值、开通、取消或 Apple 官网执行入口；这些能力
分别由 V2602 至 V2607 完成。该任务不需要新增数据库表、字段或迁移。

### 11.2 续费工作台只读列表

V2602 新增独立 `IdBusinessV2RenewalsModule`，只复用 V2 开通记录及
`IdBusinessV2ActivationStatusService`，不读取旧续费任务、旧开通记录或兑换码业务表。只读接口为：

```text
GET /api/id-business-v2/renewals/workbench
GET /api/id-business-v2/renewals/workbench/filter-options
```

两个接口都要求 `apple.renewal_task.view` 权限。默认查询条件由状态服务的
到期规则与全局预警设置共同生成，只包含预警天数内即将到期的活动记录和已到期记录；预警默认 3 天，
可设置为 1–365 天。取消、异常和无到期时间记录不会进入工作台。指定到期状态时继续调用同一状态
服务的 `buildWhere`，保证 1 小时、23 小时、7 天和已到期筛选互不重叠；指定到期日期范围时则允许
查看任意日期的活动或已到期记录。

列表支持分页、排序、关键词、客户、业务、ID、到期状态和到期日期。关键词匹配订单号、客户名、业务
名、脱敏 Apple ID 和脱敏客户网站账号。返回字段对应 Excel 工作台需要的排序、客户、ID账号、客户
网站账号、ID余额、开通业务、开通时间、到期时间和状态；当前余额从
`IdBusinessV2Account.currentBalance` 读取并转为 Decimal 字符串。响应不返回网站账号密文/哈希、
Apple ID 密文、密码、礼品卡或幂等键。

前端续费页直接调用上述接口，并提供桌面表格和移动列表。V2602 严格保持只读，不提供充值、开通、
取消、人工标记成功或 Apple 官网动作入口；这些写操作必须分别等待 V2603 至 V2607 的真实事务、
权限、执行证据和失败反馈完成后再开放。本任务不新增数据库表、字段或迁移。

续费预警设置和顶部汇总接口为：

```text
GET   /api/id-business-v2/renewals/warning-settings
PATCH /api/id-business-v2/renewals/warning-settings
GET   /api/id-business-v2/renewals/warning-summary
```

读取接口要求 `apple.renewal_task.view`。修改设置同时要求 `apple.renewal_task.view`、
`apple.renewal_task.update` 和 `notification.rule.manage`，只接受 1–365 的整数天数并写操作日志。
设置复用 `notification_rules` 中事件码 `id_business_v2.renewal.due_warning` 的系统规则，不新增
Schema 或迁移。`warning-summary` 只返回计数及最多 5 条脱敏预览，前端在应用壳挂载后读取，每
60 秒和窗口重新聚焦时刷新；该汇总不是未读通知日志，也不触发 Telegram、邮件或其他外部发送。

任意日期范围只放宽列表查看。页面对 7 天以后的记录禁用续费按钮，手工续费接口仍使用固定
`buildRenewalWorkbenchWhere` 在服务端复核 7 天安全窗口，预警天数不会改变写操作权限或范围。

### 11.3 手工续费录单（当前方案）

当前 V2 续费不执行 Apple 官网自动化。页面从续费工作台选择来源开通记录后，自动带入客户、客户
ID、脱敏 Apple ID、脱敏网站账号、ID 国家、当前业务和当前余额；操作员只录入本次续费业务、金额、
结算信息和新周期。

```text
GET  /api/id-business-v2/renewals/workbench/manual-renewal-options
POST /api/id-business-v2/renewals/:activationId/manual-renewals
```

创建接口在同一个事务中依次锁定来源开通记录和 ID，校验业务国家 UUID、ID 状态、活动锁和余额，创建订单，
按扣款前移动平均成本写 `order_consumption` 不可变流水，更新余额及人民币余额成本，计算利润并创建
新开通记录。接口使用来源开通 ID 与客户端幂等键组合为订单幂等键，重试不会重复扣款。任一步失败时
订单、流水、余额和开通记录整体回滚。

以下 11.4 至 11.6 是历史自动化方案，当前 Controller 和页面均未注册这些入口。

### 11.4 历史续费充值入口（当前未注册）

V2603 为 Excel“续费操作”中的“充值”提供系统礼品卡入账入口：

```text
POST /api/id-business-v2/renewals/:activationId/topup-credit
```

接口同时要求 `apple.renewal_task.view` 和 `apple.balance.topup` 权限。服务端先使用
`IdBusinessV2ActivationStatusService.buildRenewalWorkbenchWhere` 校验开通记录仍属于当前续费
工作台范围，再通过明确的 Service 接口调用 V2405
`IdBusinessV2GiftCardCreditService.confirmCredit`。续费模块不直接创建礼品卡、余额流水或更新
账户余额，因此不会复制或绕过既有的数据库行锁、移动平均成本、重复卡哈希、完整幂等键、加密和审计
规则。

续费来源会作为脱敏审计上下文写入原礼品卡入账审计：

```text
source = renewal_workbench
activationId = 当前开通记录
orderId / orderNo = 原订单
```

礼品卡和余额流水备注同样关联开通记录及订单，便于从续费工作台追溯到不可变账务证据；接口响应和
审计不返回礼品卡明文、Apple ID 明文、网站账号明文或内部幂等键。

V2603 的成功只表示系统数据库事务已经提交。返回值必须显式包含：

```text
systemLedgerCredited = true
appleOfficialTopupExecuted = false
appleWorkerRequired = true
```

页面标题、说明、二次确认和成功提示必须使用“礼品卡入账/系统余额”语义，并明确 Apple 官网没有自动
兑换。V2603 不调用旧 Apple 自动化任务，不创建假 Worker 结果，也不能将系统余额变化显示为 Apple
官网充值成功。V2606 接入真实 Apple Worker 后，官网动作仍必须拥有独立任务状态和页面证据，不能
覆盖或改写本任务的系统账务流水。

### 11.5 历史续费开通请求与账号占用（当前未注册）

V2604 提供续费开通请求入口：

```text
GET  /api/id-business-v2/renewals/workbench/open-options
POST /api/id-business-v2/renewals/:activationId/open-requests
```

两个接口同时要求 `apple.renewal_task.view`、`apple.renewal_task.update` 和
`apple.order.create` 权限。创建接口只允许处理仍属于 7 天续费工作台的有效开通记录；服务端在同一
事务中锁定来源开通记录和 V2 ID，复核原订单已完成、ID 启用且为 `normal`、余额足够、没有其他续费
操作占用或无关订单锁，再创建目标订单和续费操作。

目标订单使用独立状态 `waiting_external`。它保存客户、业务、脱敏网站账号快照、金额、服务端计算的
平台手续费和新周期，但不创建普通订单锁、不扣余额、不写余额成本或利润，也不生成开通记录。对应的
`IdBusinessV2RenewalOperation` 初始状态固定为 `waiting_worker`，
`appleOfficialExecuted=false`。同一来源开通只能有一个开通操作，同一目标订单和幂等键唯一；数据库
部分唯一索引保证一个 ID 同时最多存在一个活动续费操作。普通订单候选匹配和订单锁定也会排除活动
续费操作占用的 ID。

接口响应必须显式返回以下边界：

```text
renewalRequestCreated = true
accountReservedByRenewalOperation = true
systemBalanceConsumed = false
activationCreated = false
appleOfficialOpenExecuted = false
appleWorkerRequired = true
nextStep = waiting_apple_execution
```

`waiting_external` 订单不能通过现有订单扣款、完成、修改、取消、退款或删除入口人工推进。V2604
只建立真实待执行订单和并发占用，不调用旧自动化模块，也不把“已提交”显示为 Apple 官网成功。
V2606 必须接入真实 Apple Worker 或明确转人工，V2607 必须依据 Apple 页面结果证据完成扣款、开通
记录、失败反馈和占用释放。

### 11.6 历史取消自动续费请求（当前未注册）

V2605 提供关闭 Apple 自动续费的请求入口：

```text
POST /api/id-business-v2/renewals/:activationId/cancel-requests
```

接口要求 `apple.renewal_task.view` 和 `apple.renewal_task.update` 权限，请求体必须包含 2 至 2000
字符的真实取消原因和 8 至 100 位安全幂等键。服务端在事务中锁定来源开通记录与 V2 ID，复核记录仍
属于 7 天续费工作台、原订单已完成、ID 启用且状态为 `normal`，并拒绝同一来源重复取消、其他活动
续费操作和无关订单锁。

取消请求复用 `IdBusinessV2RenewalOperation`，但不创建或绑定目标订单。迁移
`20260726140000_id_business_v2_renewal_cancel_requests` 将目标订单改为可空，并通过数据库检查约束
强制：

```text
operationType = open   -> targetOrderId 必须存在
operationType = cancel -> targetOrderId 必须为空，requestReason 必须为 2 至 2000 字符
```

新操作固定使用 `operationType=cancel`、`status=waiting_worker` 和
`appleOfficialExecuted=false`，并参与同一个 ID 的活动续费操作唯一占用。创建时只写续费操作和脱敏
审计，不创建订单、余额流水或旧自动化任务，不修改系统余额、余额成本、原开通状态或到期时间。

接口响应固定包含：

```text
cancellationRequestCreated = true
accountReservedByRenewalOperation = true
sourceActivationChanged = false
systemBalanceChanged = false
appleOfficialCancellationExecuted = false
appleWorkerRequired = true
nextStep = waiting_apple_cancellation
```

页面要求填写取消原因并二次确认，列表只显示“取消 · 等待 Apple”等真实任务状态。V2605 不登录 Apple
官网，也不允许把请求创建显示成“取消成功”；Apple 官网真实关闭自动续费必须由 V2606 Worker 执行，
V2607 保存页面证据、失败原因并依据真实结果更新后续状态。

### 11.6 V2 Apple Worker 执行协议

V2606 为续费工作台的充值、开通和取消请求接入独立后台 Worker。Worker 默认启用，但“循环已启用”
只表示系统会消费任务，不代表某个 Apple 动作已经具备生产自动执行条件。三类 V2 操作映射为：

```text
topup  -> topup
open   -> open_subscription
cancel -> cancel_subscription
```

运行状态和人工重试接口：

```text
GET  /api/id-business-v2/renewals/workbench/worker-runtime
POST /api/id-business-v2/renewals/operations/:operationId/retry-worker
```

运行状态接口要求 `apple.renewal_task.view`；重试接口还要求
`apple.renewal_task.update`。只有 `waiting_manual`、`waiting_verification` 或 `failed` 操作允许重新
排队。重试会清除旧执行结果、写审计日志并回到 `waiting_worker`，不会改写 Apple 官网成功标志。

后台状态机为：

```text
waiting_worker -> processing
processing -> waiting_manual | waiting_verification | failed
processing -> external_succeeded_pending_settlement
```

只有外部执行器返回 `success`，且证据动作类型匹配、页面 URL 为 Apple 官方 HTTPS、结果状态为
`completed`、完成时间非空时，数据库才允许进入
`external_succeeded_pending_settlement`。迁移会把历史上缺少 Worker 原始证据的成功记录降级为
`waiting_manual`；数据库约束同时阻止通过普通状态更新或手工 JSON 伪造 Apple 官网成功。

生产自动执行还必须同时满足：动作 Worker 命令可用、
`APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true`、对应动作配方通过结构校验、任务包含动作级
确认字段，并且充值/开通金额没有超过明确的自动执行上限。配方结构校验覆盖 Apple 官方 HTTPS
起始/跳转 URL、步骤类型和必需字段、成功 selector/text/path 断言；不能再用任意非空字符串把
`automaticReady` 点亮。缺少配方、账号资料、确认条件或金额上限时必须转人工，验证码、设备确认和
CAPTCHA 必须进入等待验证，不能绕过 Apple 安全机制。

V2 Worker 循环配置：

```env
ID_BUSINESS_V2_APPLE_WORKER_ENABLED=false
ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS=15000
ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP=false
ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH=3
ID_BUSINESS_V2_APPLE_WORKER_STALE_MS=600000
ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE=
ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT=
APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON=
APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON=
APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON=
```

两个金额上限为空时，充值/开通固定转人工；生产 `full_auto` 配置要求显式填写正数，最多 4 位小数。
金额上限和三类配方 hash 都进入 `workerConfigFingerprint`，配置变化后必须重新取得当前指纹下的
真实 Apple 官网证据。取消不涉及金额，但仍要求有效配方、全局破坏性动作开关和任务级确认。

V2 的 `waiting_verification` 使用独立的 `IdBusinessV2RenewalManualInput` 记录接管验证码或设备确认，
不把验证码写入普通操作 payload，也不复用旧业务自动化任务表。验证码加密保存，默认 TTL 为 5 分钟；
数据库限制每个操作只能有一条未消费记录，并在 Worker 原子消费、过期或解密失败后清除密文。操作
详情只返回类型、提交人、有效期、消费/失效时间和清除状态，不返回验证码或密文。接管提交只会把
操作重新排队，仍须取得匹配动作的 Apple 官方页面证据并完成本地结算后才能显示成功。

V2606 只负责真实执行、失败反馈、转人工和保存受约束的原始 Worker 结果。即使取得官网成功证据，也
只进入“官网成功待结算”；系统扣款、新开通记录、原开通状态更新和失败后的业务占用释放由 V2607
完成。充值入口当前仍先写入系统礼品卡与余额流水，再等待 Apple 官网兑换，V2607 必须依据官网结果
做结算与异常对账。

### 11.7 不可变官网证据、结算和失败处置

V2607 在 Worker 与本地业务事务之间建立独立结算层。Worker 只能把带结构化官网证据的操作推进到
`external_succeeded_pending_settlement`；`IdBusinessV2RenewalSettlementService` 再在数据库事务中
创建证据和执行对应本地结算。接口为：

```text
GET  /api/id-business-v2/renewals/operations/:operationId
POST /api/id-business-v2/renewals/operations/:operationId/retry-settlement
POST /api/id-business-v2/renewals/operations/:operationId/resolve-failure
```

查看接口要求 `apple.renewal_task.view`；两个写接口还要求 `apple.renewal_task.update`。充值失败
冲销同时要求管理员或 `apple.balance.adjust`，因为它会真实修改余额与成本。`retry-settlement` 只重试
本地事务，不重新调用 Apple；只有已经取得官网成功证据但本地结算失败的操作可以执行。

迁移 `20260726160000_id_business_v2_renewal_settlement` 新增：

```text
id_business_v2_activations
  auto_renewal_status
  auto_renewal_changed_at

id_business_v2_renewal_operations
  settlement_attempt_count / settlement_started_at / settlement_finished_at
  settlement_error_code / settlement_message / settled_at
  failure_resolution / failure_resolution_reason
  failure_resolution_idempotency_key / failure_resolved_at / failure_resolved_by_user_id

id_business_v2_renewal_evidence
  operation_id / action_type / page_url / page_title / evidence_summary
  completed_at / worker_config_fingerprint / payload_hash / created_at
```

`id_business_v2_renewal_evidence` 一条操作最多一条。数据库触发器禁止 UPDATE 和 DELETE；插入时核对
操作必须处于官网成功待结算、动作类型必须一致、Apple 成功标志为真、Worker 指纹必须匹配。另一个
触发器禁止操作在没有证据和 `settled_at` 时进入 `completed`。Worker 原始 JSON 不是最终业务证据；
结算服务只抽取固定字段、移除 URL 查询参数和片段，并计算 SHA-256 哈希。

三类成功结算规则：

```text
open
  证据 + order_consumption 流水 + 余额/成本扣减 + 订单利润 + 新开通记录 -> completed

cancel
  证据 + 来源开通记录 auto_renewal_status=disabled -> completed
  当前权益 status 和 due_at 保持不变

topup
  证据 + 校验原 gift_card_credit 与 credited 礼品卡 -> completed
  不重复增加系统余额
```

开通结算使用 PostgreSQL 行锁并在同一个 Prisma 事务中完成。目标订单已有消费、反向流水或开通记录时
直接冲突；任何一步失败都会回滚证据和账务，并把单独的结算错误写回操作，状态继续保持
`external_succeeded_pending_settlement`。页面详情同时返回来源开通记录和本次结果开通记录，开通
成功后的自动续费展示必须读取新记录。

没有官网成功证据的 `failed`、`waiting_manual`、`waiting_verification` 操作只能走失败处置：

```text
topup -> 撤回 credited 礼品卡，写 gift_card_withdrawal，按当前平均成本扣回余额和成本
open  -> 将 waiting_external 目标订单改为 failed，不写余额流水或开通记录
cancel -> 关闭操作，不修改来源开通记录和当前权益
```

失败处置要求 2 至 500 字原因和独立幂等键，并写操作审计。证据与失败处置互斥，已经取得官网成功
证据的操作不能通过“失败关闭”绕过结算。

## 12. 第八阶段汇率采集

### 12.1 Binance OTC 原始采集契约

V2701 根据 `id记录.xlsx`“汇率采集”工作表的需求，先建立独立 Binance 原始采集层。它不复用旧
`ExchangeRatesService`，也不读取旧汇率配置、缓存或数据库记录。当前公开来源固定为：

```text
POST https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search
asset=USDT
fiat=CNY
publisherType=merchant
transAmount=5000（实际取数据库设置）
rows=20
```

表格中的“商家买入”和“商家卖出”以商家的方向命名，与交易平台广告方向映射如下：

```text
merchant_buy  -> tradeType=SELL
merchant_sell -> tradeType=BUY
```

每次 `collect()` 必须同时取得两侧有效结果才算采集成功。结果包含统一采集时间，以及每侧的来源 URL、
收到数、接受数、拒绝数和有效广告数组。广告只保存公开业务字段：

```text
sourceAdId
side
priceToRmb
minAmountRmb / maxAmountRmb
tradableAmountUsdt
paymentMethods
merchantType
merchantMonthOrderCount
merchantMonthFinishRate
merchantPositiveRate
```

金额、限额、数量和比例统一使用 `Prisma.Decimal`；禁止使用 JavaScript 浮点运算计算汇率。只接受
`USDT/CNY`、`merchant` 类型、正数价格和合理限额的广告，同一来源广告编号只保留一次。原始采集层
不会在广告不足或来源失败时补默认报价。

失败统一抛出带 `code`、方向、是否可重试和可选 HTTP 状态的结构化错误：

```text
binance_otc_timeout
binance_otc_network_error
binance_otc_http_error
binance_otc_invalid_response
binance_otc_provider_error
binance_otc_empty_side
```

V2701 的完成状态只代表“可从真实 Binance 来源取得并解析双向原始广告”。它不代表以下能力已经
完成：

```text
V2702  OKX OTC 原始采集
V2703  有效报价规则、平台内平均值和跨平台平均值
V2704  买卖中间价
V2705  成功/失败记录、采集时间和快照持久化
V2706  查询接口、手动采集和管理页面
```

因此 V2701 不新增数据库表、迁移、Controller 或前端入口。后续阶段必须继续通过 V2 汇率模块的明确
服务接口组合能力，不能反向依赖旧汇率模块，也不能把“Worker 已运行”或“有历史报价”显示为本次
实时采集成功。

### 12.2 OKX OTC 原始采集契约

V2702 新增独立 OKX 原始采集器，不调用旧 `ExchangeRatesService`，也不接受旧缓存或系统设置作为
采集成功依据。当前来源是 OKX 官方域名下由公开 P2P 市场页面使用的端点：

```text
GET https://www.okx.com/v3/c2c/tradingOrders/books
baseCurrency=usdt
quoteCurrency=cny
paymentMethod=all
userType=all
page=1
limit=100
```

请求和业务方向映射为：

```text
merchant_buy  -> side=buy
merchant_sell -> side=sell
```

响应中的 `data.buy` 和 `data.sell` 必须与请求方向一致。每条广告必须同时具有公开广告 ID、商家 ID、
非普通用户的 `creatorType`、`USDT/CNY` 币种和正数价格；公开商家 ID 只用于核验商家广告，不进入
返回对象。当前返回的认证商家类型包括 `certified` 和 `diamond`，但采集契约不把某一个当前类型写成
唯一允许值，避免 OKX 新增认证商家等级时被误判为普通用户。

采集结果保存：

```text
sourceAdId
side
priceToRmb
minAmountRmb / maxAmountRmb
tradableAmountUsdt
paymentMethods
merchantType
merchantCompletedOrderCount
merchantCompletionRate
merchantPositiveReviewRate
```

价格、金额、数量和比例全部使用 `Prisma.Decimal`。无法解析、非商家、方向或币种错误、价格不为
正数、最大限额小于最小限额以及重复广告都会被拒绝并计数。每次 `collect()` 必须同时取得买入和卖出
两侧有效商家广告才成功。

结构化错误代码为：

```text
okx_otc_timeout
okx_otc_network_error
okx_otc_http_error
okx_otc_invalid_response
okx_otc_provider_error
okx_otc_empty_side
```

OKX 公开市场端点不是本系统可控制的稳定契约；上游字段、访问策略或区域可用性改变时必须明确失败，
由后续状态页显示错误，不能回退旧报价并标记实时成功。V2702 仍不做广告质量阈值、平台平均值、跨
平台平均值、中间价、持久化、API 或页面，这些能力继续由 V2703-V2706 分阶段实现。

### 12.3 有效报价和双平台平均值

V2703 在两个原始采集器之上增加纯计算服务 `IdBusinessV2OtcAverageService`。服务不读取数据库、
缓存、旧汇率模块或系统默认价；每次调用使用 `Promise.allSettled` 同时执行 Binance 和 OKX，并保存
两个平台各自的失败代码。任何一个平台失败都不生成双平台平均结果。

有效报价策略为：

```text
minCompletedOrderCount = 10
minCompletionRate = 0.90
maxPriceDeviationRate = 0.03
minValidAdsPerSide = 3
decimalPlaces = 8
```

每个平台、每个方向独立过滤。先按以下互斥优先级检查质量字段：

```text
missing_tradable_amount
non_positive_tradable_amount
missing_order_count
low_order_count
missing_completion_rate
low_completion_rate
```

质量过滤后使用 Decimal 计算该平台该方向的中位价，再排除与中位价相差超过 3% 的
`price_outlier`。中位数偶数样本取中间两个价格的 Decimal 平均值，不转换为 JavaScript Number。
过滤后少于 3 条时抛出 `otc_average_insufficient_valid_quotes`，错误包含平台、方向、实际数量和要求
数量。

有效样本统一为：

```text
sourceAdId / side
priceToRmb
minAmountRmb / maxAmountRmb
tradableAmountUsdt
paymentMethods
merchantType
completedOrderCount
completionRate
positiveReviewRate
```

原平台的商家 ID、昵称和公开用户 ID 不进入统一样本。每个方向的结果同时包含来源 URL、采集器收到和
拒绝数量、V2703 有效和过滤数量、各原因计数、中位价、有效最低/最高价、平均价和有效样本数组，使
V2705 可以保存同一计算过程的完整证据，而不重新实现一套过滤逻辑。

平台内平均值为所有有效样本价格的算术平均值。跨平台平均严格按 Excel 的两个平台等权规则计算：

```text
combinedMerchantBuyAverageRateToRmb =
  (binanceMerchantBuyAverage + okxMerchantBuyAverage) / 2

combinedMerchantSellAverageRateToRmb =
  (binanceMerchantSellAverage + okxMerchantSellAverage) / 2
```

平台有效样本数量不同不改变平台权重。所有平均值统一使用 `ROUND_HALF_UP` 保留 8 位。V2703 不返回
`midRate` 或 `midPrice`；V2704 只能基于同一份 V2703 结果计算买卖中间价，不能重新采集或混用不同
批次。V2703 同样不负责数据库持久化、Controller 或页面。

### 12.4 买卖中间价

V2704 新增 `IdBusinessV2OtcMidRateService`，它只依赖
`IdBusinessV2OtcAverageService`，不注入 Binance、OKX 采集器，也不读取数据库、缓存、旧汇率模块
或系统默认价。`collectAndCalculate()` 对 V2703 平均服务只调用一次，并把该结果原样传给纯函数
`calculate()`。

中间价公式为：

```text
midRateToRmb =
  (combinedMerchantBuyAverageRateToRmb + combinedMerchantSellAverageRateToRmb) / 2
```

计算使用 `Prisma.Decimal`，除数也是 Decimal，最终使用 `ROUND_HALF_UP` 保留 8 位。返回结果在
V2703 完整平均结果上只增加 `midRateToRmb`，原 `averagedAt`、`platforms`、有效样本和双平台平均值
保持同一对象引用，使 V2705 可以把同一批证据原子保存，不能用另一次采集替换其中任意部分。

服务只接受有效的 `USDT/CNY`、合法 `averagedAt`、8 位精度策略以及两个正数 Decimal 平均值。无效
输入抛出 `otc_mid_rate_invalid_average_result`；V2703 的平台采集失败、来源契约失败和样本不足错误
不在 V2704 内捕获或改写，因此不会返回上次中间价、单平台中间价或默认成功值。

V2704 不新增数据表、迁移、Controller 或前端页面。V2705 必须接收这一份完整结果，在同一持久化
事务中保存采集批次、平台方向快照、有效样本、综合平均值和中间价；失败批次不能生成成功快照。

### 12.5 采集批次与不可变快照

V2705 增加 `IdBusinessV2ExchangeRatePersistenceService`，只依赖 V2704 的
`IdBusinessV2OtcMidRateService`。每次采集在访问外部平台前先创建独立批次：

```text
status = running
triggerType = manual | scheduled | system
asset = USDT
fiat = CNY
startedAt
triggeredByUserId（仅人工触发）
```

人工触发必须具有合法操作人 UUID；定时和系统触发不得附带操作人，避免后台任务伪装为人工操作。
采集成功后，在一个 Prisma 事务中写入：

```text
1 个综合快照
4 个平台方向快照：Binance/OKX × merchant_buy/merchant_sell
每个平台方向的全部有效报价样本
V2703 固定质量策略
批次 success 状态
不包含商家身份和样本明细的审计摘要
```

综合快照保存同一批次的双平台买入平均、卖出平均和中间价。平台方向快照保存来源契约、官方 URL、
采集时间、收到/采集器接受/采集器拒绝/有效/过滤数量、七种过滤原因、中位价、有效价格区间和平台
平均价。有效样本保存公开广告 ID、Decimal 价格和限额、可交易数量、支付方式及质量指标，但不保存
商家 ID、昵称或公开用户 ID。

任一外部采集、过滤、计算或成功事务失败时，成功数据全部回滚，原批次在另一个事务中进入 `failed`，
保存结构化错误代码、来源、方向、是否可重试和经过约束的安全详情。未知异常不会保存原始异常文本或
堆栈。失败批次不读取历史快照、缓存或默认汇率，也不能拥有综合快照。

数据库迁移 `20260726170000_id_business_v2_exchange_rate_snapshots` 进一步强制：

1. 成功批次必须且只能拥有一个综合快照。
2. 成功快照必须恰好包含四个平台方向组合。
3. 每个方向的 `validAdCount` 必须等于实际保存的样本数量。
4. 非成功批次不能拥有快照。
5. 综合中间价必须等于买入和卖出综合平均值的 8 位 Decimal 中间值。
6. 完成批次、综合快照、平台方向快照和样本均不可修改或删除。

V2705 不提供 Controller 或前端入口。V2706 只能通过查询服务读取这些不可变批次和快照，并通过
持久化服务发起新的人工或定时采集；页面不能直接修改汇率证据，也不能把最后成功快照显示为本次采集
成功。

### 12.6 查询、自动采集和管理页面

V2706 在 V2705 的不可变快照上增加只读查询服务、自动采集 Worker 和 V2 管理页面，不复用旧汇率
服务。对外接口为：

```text
GET  /api/id-business-v2/exchange-rates
GET  /api/id-business-v2/exchange-rates/overview
GET  /api/id-business-v2/exchange-rates/runtime
GET  /api/id-business-v2/exchange-rates/effective
GET  /api/id-business-v2/exchange-rates/settings
PATCH /api/id-business-v2/exchange-rates/settings
POST /api/id-business-v2/exchange-rates/collect
GET  /api/id-business-v2/exchange-rates/runs
GET  /api/id-business-v2/exchange-rates/runs/:id
GET  /api/id-business-v2/exchange-rates/manual-entries
POST /api/id-business-v2/exchange-rates/manual-entries
GET  /api/id-business-v2/exchange-rates/manual-entries/:id
```

列表支持分页、关键词、状态、触发方式、平台、采集日期和排序。详情读取一个既有批次及其综合快照、
四个平台方向快照和全部有效样本，不提供修改、删除或人工改状态接口。`overview.latestRun` 表示最新
一次真实尝试，`overview.lastSuccess` 表示最后一次成功快照；最新批次失败时，页面必须同时显示失败
原因和上一次成功汇率，不能把历史成功记录标成最新采集成功。

权限拆分为：

```text
apple.exchange_rate.view     查看列表、概览、运行状态和详情
apple.exchange_rate.collect  人工发起一次新采集
apple.exchange_rate.manage   修改采集周期和目标成交额
apple.exchange_rate.create   新增独立人工汇率记录
```

财务、运营和技术角色默认拥有查看权限，运营拥有立即采集权限；只有管理员拥有设置管理权限。
数据库部分唯一索引保证任意时刻最多只有一个 `running` 批次。调度器每 30 秒检查数据库
`nextRunAt`，使用 PostgreSQL 原子更新抢占到期任务；多实例只能有一个实例取得执行权。超时运行批次
会先恢复为明确失败，不能伪装成功。

V2 汇率默认设置为：

```text
autoEnabled=true
intervalMinutes=30
targetAmountRmb=5000
nextRunAt=now()
```

业务设置保存在单例数据库记录中；`ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED` 只作为紧急联网总
开关。保存设置后立即安排一次到期采集。人工记录使用独立接口和列表，不会成为 `/effective` 的业务
汇率；旧根列表和详情接口仅作为人工记录兼容别名保留。

Supabase 免费运行时不依赖进程内 `setInterval`。数据库 `pg_cron` 每 30 分钟通过 `pg_net` 调用带
独立 Bearer 密钥的汇率 Cron 接口，接口原子抢占 `nextRunAt` 后执行一次真实采集。每次 Cron 调用
无论本次是否到期，都会运行固定保留策略：删除开始时间早于当前时间一个月、已经结束且未被加卡账务
引用的联网采集批次、综合快照、平台方向快照和原始样本。人工汇率表不参与清理；被
`id_business_v2_gift_cards.exchange_rate_snapshot_id` 引用的旧快照及其完整证据链继续保留。
Edge Function 和 Vault 必须保存同一份至少 32 字符的独立 Cron 密钥，密钥不得进入前端或仓库。

管理页面 `/v2/exchange-rates` 显示最后成功中间价、买卖综合平均价、有效样本数、最新失败、自动
运行状态、下次执行、官方来源、自动/人工历史和批次详情。最新尝试失败或成功值过期时，
`/effective` 不返回可自动带入的汇率。加卡提交保存最终汇率、来源快照、预填值和人工修改标记。
桌面端使用表格，移动端使用固定结构的记录列表；详情在移动端使用全宽抽屉，多列原始样本保留局部
横向滚动，不引起页面级横向溢出。
