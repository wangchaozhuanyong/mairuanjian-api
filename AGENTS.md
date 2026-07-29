# AGENTS.md

## 项目名称

Apple ID 代充业务管理系统 + 兑换码自动发货系统

## 项目定位

这是一个后台管理系统，包含两个相互独立的业务区：

1. Apple ID 代充业务管理系统
2. 兑换码自动发货系统

两个业务区可以共用以下公共模块：

- 客户管理
- 来源平台设置
- 员工账号
- 角色权限
- 系统通知设置
- 操作日志
- 附件上传
- 系统设置

但是两个业务区的业务数据、订单逻辑、成本逻辑、报表逻辑必须分开。

## 强制模块边界

### Apple ID 业务区

Apple ID 业务区处理：

- Apple ID 资料
- Apple ID 密码、密保、手机号等敏感资料
- Apple ID 当前余额
- Apple ID 移动加权平均成本
- Apple ID 充值记录
- Apple ID 消费记录
- Apple ID 余额修正
- Apple ID 业务设置
- Apple ID 订单录入
- Apple ID 自动匹配
- Apple ID 锁定规则
- Apple ID 开通记录
- Apple ID 到期提醒
- 续费任务中心
- Apple ID 操作计划
- 待取消订阅
- 待充值续费
- 等待自动续费
- Apple ID 自动化任务中心
- Apple ID 利润报表

### 兑换码业务区

兑换码业务区处理：

- 兑换码业务设置
- 兑换码批量导入
- 兑换码库存
- 兑换码面值
- 兑换码成本
- 手工订单导入
- 外部订单记录
- 商品/SKU 映射
- 自动匹配兑换码
- 自动发货
- 发货模板
- 发货失败处理
- 售后补发
- 兑换码利润报表

### 禁止耦合

- 兑换码模块不得依赖 Apple ID 表。
- Apple ID 模块不得依赖兑换码库存表。
- 兑换码订单不得生成 Apple ID 开通记录。
- Apple ID 订单不得消耗兑换码库存。
- 发货模板属于兑换码业务，只服务兑换码发货和售后补发。
- 系统通知模板属于系统通知设置，不允许绑定到兑换码发货流程。
- 两个业务区可以共用 customers、source_platforms、users、roles、permissions、audit_logs、attachments。

## 推荐技术栈

- 后端：NestJS + TypeScript
- ORM：Prisma
- 数据库：PostgreSQL
- 缓存/队列：Redis + BullMQ
- 前端：Vue 3 + Vite + TypeScript + Element Plus
- 状态管理：Pinia
- HTTP：Axios
- 部署：Docker Compose
- 文件存储：本地文件或 MinIO，后期可切换对象存储

## 金额和成本规则

- 所有金额字段必须使用 Decimal。
- 禁止使用 float/double 处理金额。
- Apple ID 成本采用移动加权平均成本，不采用 FIFO。
- Apple ID 充值不需要手续费字段。
- 平台手续费属于订单层成本，不属于 Apple ID 充值成本。
- Apple ID 订单利润公式：

```text
订单利润 = 客户实收金额 - Apple余额消耗成本 - 平台手续费 - 退款/补发损耗
```

- Apple余额消耗成本公式：

```text
Apple余额消耗成本 = 消耗外币金额 × 当前平均成本
```

## 移动加权平均成本规则

充值时：

```text
新余额 = 原余额 + 充值面值
新余额人民币成本 = 原余额人民币成本 + 本次充值人民币成本
新平均成本 = 新余额人民币成本 ÷ 新余额
```

消费时：

```text
本次消费成本 = 消耗金额 × 消费时平均成本
消费后余额 = 消费前余额 - 消耗金额
消费后余额人民币成本 = 消费前余额人民币成本 - 本次消费成本
```

## 敏感信息规则

以下字段必须加密保存：

- Apple ID 密码
- 密保答案
- 完整兑换码
- 平台 access token
- 平台 app secret
- API 密钥

以下字段默认脱敏展示：

- Apple ID 邮箱
- 手机号
- 备用邮箱
- 完整兑换码
- 密保答案
- 平台买家信息

查看、复制、导出敏感字段必须写 audit log。

## 状态字段要求

状态必须使用枚举，不允许随意字符串。

例如：

- Apple ID 状态：normal、need_verify、locked、password_error、risk、unknown
- 任务状态：pending、processing、waiting_customer、waiting_payment、waiting_auto_renewal、waiting_manual_verify、completed、cancelled、failed、abnormal、postponed
- 兑换码状态：unsold、locked、delivered、delivery_failed、after_sale、reissued、voided、refunded

## API 规则

- API 必须统一返回格式。
- 列表接口必须支持分页、搜索、排序。
- 创建、修改、删除操作必须写 audit log。
- 敏感字段接口必须单独做权限校验。
- 禁止在日志里输出密码、密保、完整兑换码、token。

## 前端规则

- 使用 Vue 3 + TypeScript + Element Plus。
- 所有列表页必须支持搜索、筛选、排序、分页。
- 敏感字段默认脱敏。
- 所有表单必须做基础校验。
- 权限不足时隐藏按钮并阻止 API 调用。
- 复杂状态要用标签展示，例如“可用/不可用/需确认”。
- V2 表单字段标签必须位于控件左侧，统一使用 `label-position="left"`；禁止
  `label-position="top"` 和任何“标签在上、输入框在下”的等价布局。
- 必填星号必须紧跟字段标题右侧，所有 V2 `el-form` 统一设置
  `require-asterisk-position="right"`，禁止把星号放在标题左侧。
- 窄屏可以缩窄或换行左侧标签，多列表单可以折叠为单列，但不得改回顶部标签。
- 业务流程中的关联资料快捷新增应使用右侧抽屉并留在当前页；保存后必须自动回填并选中新资料，
  同时复用正式创建接口、权限和审计规则。

### V2 页面加载强制规则

- 所有 V2 路由业务页面必须遵守 `docs/V2_LOADING_STANDARD.md`，并通过
  `npm run check:v2-loading-standard`。
- V2 必须先挂载应用壳，再通过 Boot Gate 完成会话和首个路由确认；禁止在 `mount` 前等待鉴权、
  `router.isReady()` 或 Element Plus 组件合集，也禁止在 `v2.html` 伪造后台侧边栏和表格。
- V2 Element Plus 必须使用官方 resolver 按需引入，不得加载全量 CSS 或引用旧后台的运行时组件
  预加载插件。
- 会话初始化统一使用幂等 `ensureSessionReady()`；退出、会话过期和身份变化必须清空 V2 查询缓存
  并重建路由内容，防止旧身份请求、草稿或页面状态泄露。
- 首次 Chunk 失败按构建版本最多自动刷新一次；已有稳定页面的路由 Chunk 失败必须保留当前页面，
  且只能显示一个布局内错误；用户明确重试后允许重载目标地址，以绕过浏览器缓存的失败模块记录。
- 路由代码只允许由明确意图预取：鼠标短暂停留后、键盘聚焦或确认点击；离开目标时取消尚未开始的
  预取，省流量、2G、离线或后台标签页不得推测预取。禁止空闲批量预取全部页面和提前请求业务数据。
- 性能指标必须区分 `route-start`、`route-code-ready` 和 `route-data-ready`；Router `afterEach`
  只能表示路由代码就绪，业务数据就绪必须由当前模块真实查询缓存或网络成功上报。
- 页面必须使用 `V2AsyncRegion` 和 `useV2ModuleQuery` 承载真实远程数据；模块必须声明
  `loadingTier`，不得新增或继续使用只缓存完成标记的 `useV2ModuleRefresh` 页面。
- 首次无数据时必须通过 `V2AsyncRegion` 显式选择与内容一致的共享骨架类型；缓存命中不闪烁；
  刷新、筛选、分页和页签切换保留最后成功内容，超过 120ms 后只显示区域顶部进度线。
- 同一读取请求只能有一个主加载反馈。刷新按钮在请求期间只允许禁用，禁止同时显示按钮 loading、
  全局“后台更新中”、浮动刷新卡片、旋转指示器或遮挡内容的蒙层。
- 已有数据刷新失败必须保留原内容并提供重试；请求成功后才能显示空状态。
- V2 页面禁止直接使用 `v-loading`、`el-skeleton`、`ElLoading`、页面专用加载遮罩或
  `onActivated(load...)`。
- 写操作只允许按钮、当前行、抽屉或弹窗级 loading，禁止用全页遮罩代替局部状态。
- KeepAlive 只允许用于明确需要跨菜单保留未提交草稿的订单录入页；其他页面卸载组件并通过查询缓存
  复用服务端数据，不保留筛选、分页、页签、抽屉或弹窗等临时 UI 状态。
- 新功能只能进入 V2；旧后台保持冻结，不允许新增旧后台页面或复制旧加载方式。

## 开发规则

- 每次只完成 docs/TASKS.md 中的一个明确任务。
- 不要一次性开发整个系统。
- 每个任务完成后必须说明：
  1. 修改了哪些文件
  2. 新增了哪些接口
  3. 新增了哪些表或字段
  4. 如何运行迁移
  5. 如何测试
  6. 是否存在未完成事项
- 每个业务 service 必须写基础单元测试。
- 所有数据库迁移必须通过 Prisma migration 管理。
- 不允许硬编码账号、密码、密钥、token。
- 环境变量写入 .env.example。

## 验收要求

每个阶段必须能独立运行和验收。

MVP 优先级：

1. 登录权限和操作日志
2. 客户和来源平台
3. Apple ID 管理
4. Apple ID 余额和平均成本
5. Apple ID 订单录入和自动匹配
6. Apple ID 续费任务中心
7. 兑换码批量导入和半自动发货
8. 兑换码手工订单和外部来源订单处理
9. Apple ID 自动化任务中心
