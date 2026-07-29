# 开发任务清单

## Phase 0 - 项目初始化

- [x] T0001 初始化 monorepo 项目结构
- [x] T0002 创建 docker-compose，包含 PostgreSQL、Redis、MinIO
- [x] T0003 初始化 NestJS API
- [x] T0004 初始化 Vue3 Admin
- [x] T0005 配置 Prisma
- [x] T0006 添加 README 和 .env.example

## Phase 0.5 - 工程质量底座

- [x] T0051 初始化 Git 并配置 GitHub remote
- [x] T0052 接入 ESLint 和 Prettier
- [x] T0053 接入后端环境变量校验
- [x] T0054 接入统一 API 响应拦截器
- [x] T0055 接入统一 HTTP 异常过滤器
- [x] T0056 接入 PrismaModule 和 PrismaService 基础设施
- [x] T0057 安装并验证 Docker Desktop 或确认数据库替代方案
- [x] T0058 接入 CI 质量门禁

## Phase 1 - 登录、权限、日志

- [x] T0101 创建 users、roles、permissions、user_roles、role_permissions 表
- [x] T0102 实现登录接口和 JWT
- [x] T0103 实现 RBAC 权限守卫
- [x] T0104 实现后台登录页和基础布局
- [x] T0105 实现用户管理页面和接口
- [x] T0106 实现角色权限页面和接口
- [x] T0107 实现操作日志模块
- [x] T0108 实现附件上传模块
- [x] T0109 实现敏感操作日志拦截器

说明：敏感操作日志拦截器已提供 `@SensitiveAction` 基础设施；后续 Apple ID 密码、礼品卡完整代码、兑换码完整内容等敏感查看接口必须复用该能力。

## Phase 2 - 公共模块

- [x] T0201 实现客户管理后端
- [x] T0202 实现客户管理前端
- [x] T0203 实现客户详情页，预留订单、开通记录、任务区域
- [x] T0204 实现来源平台设置后端
- [x] T0205 实现来源平台设置前端
- [x] T0206 实现发货模板模块后端
- [x] T0207 实现发货模板前端
- [x] T0208 实现公共列表搜索、分页、排序组件

## Phase 3 - Apple ID 核心模块

- [x] T0301 创建 apple_accounts 表；敏感字段第一版加密保存在账号表，后续如需拆表再迁移 apple_account_secrets
- [x] T0302 实现 Apple ID 基础 CRUD
- [x] T0303 实现 Apple ID 密码、密保等敏感字段加密保存
- [x] T0304 实现 Apple ID 批量导入
- [x] T0305 在 apple_accounts 实现当前余额、余额人民币成本和移动加权平均成本字段；后续如需多币种汇总再拆 apple_balance_summary
- [x] T0306 实现 Apple ID 充值记录和移动加权平均成本
- [x] T0307 实现 Apple ID 消费记录
- [x] T0308 实现 Apple ID 余额修正
- [x] T0309 实现 Apple ID 状态检测记录
- [x] T0310 实现 Apple ID 详情页
- [x] T0311 实现查看敏感字段权限和操作日志
- [x] T0312 实现 Apple ID 搜索、筛选、排序、分页

## Phase 4 - Apple ID 订单和匹配

- [x] T0401 创建 apple_services 表
- [x] T0402 实现 Apple ID 业务设置后端和前端
- [x] T0403 创建 apple_service_platform_mappings 表
- [x] T0404 实现业务来源平台映射
- [x] T0405 创建 apple_orders、service_activations、apple_account_locks 表
- [x] T0406 实现 Apple ID 自动匹配接口
- [x] T0407 实现锁定规则1：按业务锁定
- [x] T0408 实现锁定规则2：全局锁定
- [x] T0409 实现 Apple ID 订单录入页面
- [x] T0410 实现可用 Apple ID 选择弹窗
- [x] T0411 实现订单提交后生成开通记录
- [x] T0412 实现订单提交后扣减余额并生成消费记录
- [x] T0413 实现订单利润计算
- [x] T0414 实现 Apple ID 开通记录列表和详情
- [x] T0415 实现 Apple ID 利润报表

## Phase 5 - 续费任务中心

- [x] T0501 创建 renewal_tasks 表
- [x] T0502 实现到期前 N 天自动生成联系客户任务
- [x] T0503 实现客户续费状态流转
- [x] T0504 实现联系客户、催回复、收款确认任务
- [x] T0505 实现待取消订阅任务
- [x] T0506 实现待充值续费任务
- [x] T0507 实现等待自动续费任务
- [x] T0508 创建 apple_account_action_plans 和 apple_account_action_plan_items 表
- [x] T0509 实现 Apple ID 操作计划生成
- [x] T0510 实现误扣费风险提醒
- [x] T0511 实现续费工作台：今日待办
- [x] T0512 实现续费工作台：按 Apple ID 分组
- [x] T0513 实现待取消订阅页面
- [x] T0514 实现待充值续费页面
- [x] T0515 实现等待自动续费页面
- [x] T0516 实现任务备注、处理结果备注、凭证上传
- [x] T0517 实现续费任务筛选、排序、分页

说明：T0516 已完成任务备注、处理结果备注、凭证附件上传、凭证关联保存和受控下载。Apple ID 操作计划第一版已支持按账号聚合、误扣费风险、建议充值和人工确认完成；`complete` 入口只代表操作员已实际处理并核实，不代表系统自动登录 Apple 官网执行续费、取消订阅或扣费验证，后续可增强批量分配和自动化任务联动。

## Phase 6 - 兑换码库存和半自动发货

- [x] T0601 创建 code_services 表
- [x] T0602 实现兑换码业务设置
- [x] T0603 创建 code_platform_mappings 表
- [x] T0604 实现兑换码平台商品/SKU映射
- [x] T0605 创建 redeem_code_batches、redeem_codes 表
- [x] T0606 实现兑换码批量导入
- [x] T0607 实现兑换码去重
- [x] T0608 实现兑换码库存列表
- [x] T0609 实现查看完整兑换码权限和日志
- [x] T0610 创建 code_platform_orders 表
- [x] T0611 实现手工订单导入
- [x] T0612 实现订单自动匹配兑换码面值
- [x] T0613 实现锁定未售兑换码
- [x] T0614 实现一键生成发货内容
- [x] T0615 创建 code_delivery_logs 表
- [x] T0616 实现半自动发货记录
- [x] T0617 实现发货防重复
- [x] T0618 创建 code_after_sales、code_refund_records 表
- [x] T0619 实现售后补发
- [x] T0620 实现兑换码利润报表

## Phase 7 - 兑换码半自动发货

- [x] T0701 设计兑换码订单交付流程
- [x] T0702 实现手工订单发货入口
- [x] T0703 实现兑换码锁定和防重复发货
- [x] T0704 实现发货失败转人工
- [x] T0705 实现发货模板绑定
- [x] T0706 实现售后补发
- [x] T0707 实现兑换码利润报表

说明：Phase 7 当前完成兑换码半自动发货、失败转人工、售后补发和利润报表入口；不保留外部交易平台自动同步、自动退款或平台轮询任务。

## Phase 8 - Apple ID 自动化任务中心

- [x] T0801 创建 automation_tasks 表
- [x] T0802 实现自动化任务 CRUD
- [x] T0803 实现自动化任务队列
- [x] T0804 实现可配置 Apple 余额 Worker 和系统快照兜底
- [x] T0805 实现检测状态任务队列和真实官网 Worker 前置底座
- [x] T0806 接入充值处理 Worker 桥接和人工兜底
- [x] T0807 接入取消订阅 Worker 桥接和人工兜底
- [x] T0808 接入修改手机号/密保 Worker 桥接和人工兜底
- [x] T0809 实现自动化任务日志和截图凭证
- [x] T0810 实现自动化任务失败转人工
- [x] T0811 实现自动化任务结果回写

说明：Phase 8 当前完成自动化任务中心的数据表、接口、前端页面、任务日志、截图附件关联、失败转人工和人工结果回写。ID 余额入口已升级为可配置 Apple 余额 Worker；缺 Worker 时系统余额快照仅作参考并转人工，不会写实时余额成功。检测状态不允许再用系统当前状态冒充官网结果，必须由 Apple 官网 Playwright Worker 登录判定，或由人工登录 Apple 官网后真实回写。充值、取消订阅、修改手机号、修改密保、检查续费已接入可配置 Apple 动作 Worker 桥接；缺 Worker、执行失败或缺官网页面证据时统一转人工/失败，不会伪装完成。

## 每个任务的完成要求

每个任务完成后必须输出：

1. 修改文件列表
2. 新增接口列表
3. 数据库变更说明
4. 如何运行迁移
5. 如何测试
6. 是否有未完成事项

## 禁止事项

- 不要一次性开发多个 Phase。
- 不要在没有 PRD 和 DATABASE 依据时随意建表。
- 不要让 Apple ID 模块依赖兑换码模块。
- 不要让兑换码模块依赖 Apple ID 模块。
- 不要用 float 处理金额。
- 不要明文保存敏感信息。

## Phase 9 - 通知设置

- [x] T0901 创建 notification_channels、notification_rules、notification_templates、notification_logs、telegram_configs 表
- [x] T0902 实现 Telegram Bot Token 加密保存和脱敏展示
- [x] T0903 实现通知规则 CRUD 和启用/停用
- [x] T0904 实现 Telegram 测试发送
- [x] T0905 实现系统站内通知
- [x] T0906 实现通知日志列表、筛选、重试
- [x] T0907 接入 Apple ID 到期、余额不足、状态异常等通知事件
- [x] T0908 接入兑换码低库存、缺货、自动外部发货失败通知事件
- [x] T0909 接入平台接口异常和授权过期通知事件
- [x] T0910 接入系统安全和运维异常通知事件

说明：Phase 9 当前完成通知设置基础底座、后端接口、权限、前端页面、日志重试、默认通知规则/模板 seed、内部 `triggerEvent` 触发入口，并已接入 Apple ID 续费到期/余额不足/状态异常、兑换码低库存/缺货/重复导入/导入失败/发货失败、通用平台连接异常、平台授权即将过期/已失效、异常登录/连续登录失败安全事件、备份失败、数据库异常、队列积压和磁盘不足事件。

补充：Phase 11 数据中心已接入备份失败通知事件 `ops.backup.failed`；Phase 12 健康快照已接入 `ops.database.connection_abnormal`、`ops.queue.backlog`、`ops.disk.low`。

## Phase 10 - 安全中心

- [x] T1001 创建 login_logs、active_sessions、security_settings、ip_whitelists 表
- [x] T1002 创建 sensitive_access_logs、sensitive_access_approvals 表
- [x] T1003 实现登录日志记录和异常登录识别
- [x] T1004 实现在线会话列表和强制下线
- [x] T1005 实现密码策略配置
- [x] T1006 实现 MFA 设置结构
- [x] T1007 实现 IP 白名单配置
- [x] T1008 实现敏感字段访问日志
- [x] T1009 实现敏感字段访问审批流程
- [x] T1010 实现敏感操作记录查询

说明：Phase 10 当前完成安全中心数据库迁移、后端接口、权限 seed、前端页面、登录成功/失败日志、登录成功会话记录、会话强制下线、密码策略/MFA 设置、IP 白名单、敏感访问日志列表、敏感访问审批流转和敏感操作审计查询。异常登录第一版支持外部传入 abnormal 标记，以及同一账号或同一 IP 在 15 分钟内累计达到密码策略 `maxFailedAttempts` 后自动标记异常并触发连续失败通知。MFA 真实绑定、恢复码和重置流程已在 Phase 18 完成；复杂设备指纹、地理位置会在后续安全增强阶段继续补充。

补充验证记录：安全中心 MFA 和密码策略已从“配置保存”收紧为登录链路真实读取。已绑定 MFA 的账号登录必须输入动态验证码或恢复码；全局 MFA 开启且“管理员强制”开启后，未绑定 MFA 的 `admin` 角色账号会在登录时被阻止并写入 `mfa_not_bound` 登录日志。密码策略的 `maxFailedAttempts` 会参与连续登录失败阈值，页面保存后不会自动重置历史密码，但后续新建用户、更新密码和异常登录识别都会读取当前策略。后台文案和 `docs/FEATURE_CAPABILITY_MATRIX.md` 已同步边界，`check:capability-boundaries` 已加入防回退检查。

补充验证记录：安全中心 IP 白名单的 `automation` 作用域已收口。当前后端登录和 JWT 守卫真实读取的是 `admin/api` 白名单，尚未存在独立自动化 HTTP 守卫；因此新建或更新 IP 白名单时提交 `scope=automation` 会被后端拒绝，不再允许保存一个看起来限制 Worker、实际无人读取的规则。后台默认范围下拉只保留“后台”和“API”，历史 `automation` 记录仅可作为“自动化（保留，未接入守卫）”显示；真实能力矩阵和 `check:capability-boundaries` 已同步防回退。

## Phase 11 - 数据中心

- [x] T1101 创建 backup_jobs、restore_jobs、data_import_jobs、data_export_jobs 表
- [x] T1102 创建 recycle_bin_records、system_parameters、data_dictionaries 表
- [x] T1103 实现数据备份任务记录
- [x] T1104 实现数据恢复任务记录和审批说明
- [x] T1105 实现导入任务列表、错误报告和状态流转
- [x] T1106 实现导出任务列表、敏感字段标记和下载过期
- [x] T1107 实现回收站记录和恢复入口
- [x] T1108 实现数据清理任务记录
- [x] T1109 实现重复数据合并任务记录
- [x] T1110 实现数据字典和系统参数管理

说明：Phase 11 当前完成数据库迁移、权限 seed、默认系统参数/数据字典 seed、后端接口、审计日志、备份失败通知事件、前端数据中心页面。数据中心后续已补齐备份、恢复演练、导入、导出和部分回收站真实恢复；含敏感字段导出已接入 `sensitive_export` 后端硬门禁，创建、执行或下载 `containsSensitive=true` 的导出任务前都会检查开关，未启用时拒绝。数据清理已支持回收站、过期会话、旧定时任务日志、已读通知、旧平台接口日志、旧错误日志、过期导入文件、过期导出文件等已接执行器，重复合并已支持客户合并；其他未接执行器的模块不允许创建任务台账，后续再按模块扩展。

## Phase 12 - 运维监控

- [x] T1201 创建 system_health_snapshots、queue_status_logs、cron_job_logs 表
- [x] T1202 创建 platform_sync_logs、error_logs 表
- [x] T1203 实现 API、数据库、Redis、文件存储状态检查
- [x] T1204 实现队列状态、积压和失败任务监控
- [x] T1205 实现定时任务状态监控
- [x] T1206 实现平台同步状态监控
- [x] T1207 实现自动化 Worker 状态监控
- [x] T1208 实现磁盘空间监控
- [x] T1209 实现最近错误列表和错误详情

说明：Phase 12 当前完成数据库迁移、权限 seed、后端接口、前端运维监控页面、健康快照记录、队列状态记录、平台配置检查日志、错误日志记录和运维异常通知触发。第一版 Redis、Telegram、文件存储和 Worker 以真实连通性、配置状态和证据状态展示；未配置、连接失败或缺生产证据时显示 warning/error，不会写成成功。

## Phase 13 - 网站维护

- [x] T1301 创建 app_announcements、maintenance_windows、feature_flags、app_versions 表
- [x] T1302 实现系统公告管理
- [x] T1303 实现维护模式配置
- [x] T1304 实现版本信息和更新日志管理
- [x] T1305 实现功能开关管理
- [x] T1306 实现菜单配置
- [x] T1307 实现主题配置
- [x] T1308 实现系统参数管理

说明：Phase 13 当前完成数据库迁移、权限 seed、默认维护配置 seed、后端接口、审计日志、前端网站维护页面，以及网站维护、功能开关/菜单/主题运行时配置、版本信息、更新日志、系统参数菜单入口接入。系统公告已接入后台全局公告带，`GET /api/maintenance/announcements/active` 会按启用、未删除和开始/结束时间窗口筛选后展示给已登录后台用户；该能力不等于客户前台网站公告。维护模式已接入公开只读状态接口和 Admin 前端路由守卫，维护开启时非允许角色会被引导到维护模式页；该能力不等同于 Nginx/CDN/API 网关级拦截。功能开关已新增 `GET /api/maintenance/feature-flags/effective` 有效快照接口，并接入 `featureFlagKey=apple_automation_worker` 控制 ID 自动化工作台菜单、页签和路由访问，接入 `sensitive_export` 控制含敏感字段导出任务创建、执行和下载；未声明 `featureFlagKey` 且未在后端业务逻辑读取的普通 key 仍只是配置记录。菜单配置和主题配置已由 AdminLayout 运行时读取并应用：菜单配置会影响后台菜单、全局搜索、工作区页签和当前页面落点，主题配置会影响主色、密度、侧边栏明暗和表格斑马纹；系统配置入口保留保护，配置接口失败或非法颜色会回退默认值。

## Phase 14 - 审计日志中心和平台接口状态

- [x] T1401 统一操作日志、敏感查看日志、登录日志、导出日志查询入口
- [x] T1402 实现权限变更日志查询
- [x] T1403 实现自动化任务日志查询
- [x] T1404 实现平台接口日志查询
- [x] T1405 实现 Telegram、文件存储、自动化服务接口状态页
- [x] T1406 实现接口配置检查和重新授权入口

说明：Phase 14 当前完成审计日志中心分类接口、前端多标签审计页面、平台接口状态接口、平台接口状态前端页面、配置检查入口和授权配置/OAuth 发起回调入口。第一版复用 `audit_logs`、`sensitive_access_logs`、`login_logs`、`data_export_jobs`、`automation_task_logs`、`platform_sync_logs` 等既有日志表，不新增数据库表。除 Telegram、文件存储、自动化服务等已接入检查器外，通用平台状态页只检查授权配置和本地日志，不证明真实平台订单、发货或退款 API 已接通。

## Phase 15 - 通用表格和查询能力

- [x] T1501 创建 user_table_views 表
- [x] T1502 实现统一日期快捷筛选：今天、昨天、近7天、近30天、本月、上月、自定义
- [x] T1503 实现统一搜索、筛选、排序、分页、刷新能力
- [x] T1504 实现批量操作和导出能力
- [x] T1505 实现列显示配置、密度切换、保存视图
- [x] T1506 实现筛选标签回显和一键清空筛选
- [x] T1507 将 Apple ID 订单真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1508 将兑换码订单真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1509 将 Apple ID 管理真实列表迁移到 `TableToolbar` 保存视图范式
- [x] T1510 将兑换码库存真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1511 将客户管理真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1512 将 Apple ID 续费任务真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1513 将 Apple ID 开通记录真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1514 将 Apple ID 操作计划真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1515 将 Apple ID 自动化任务真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1516 将 Apple ID 业务设置真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1517 将兑换码业务设置真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1518 将发货模板真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1519 将兑换码订单真实列表迁移到 `TableToolbar` 保存视图范式，复用兑换码订单后端排序白名单
- [x] T1520 将售后补发真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1521 将附件中心真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1522 将 Apple ID 余额对账真实列表迁移到 `TableToolbar` 保存视图范式，复用 Apple ID 账号后端排序白名单
- [x] T1523 将 Apple ID 财务对账、Apple ID 报表和兑换码报表迁移到 `TableToolbar` 保存视图范式
- [x] T1524 将用户管理真实列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1525 将权限管理角色列表迁移到 `TableToolbar` 保存视图范式
- [x] T1526 将审计日志中心操作日志迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1527 将审计日志中心敏感查看日志迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1528 将审计日志中心登录日志迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1529 将审计日志中心导出日志迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1530 将审计日志中心权限变更日志迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1531 将审计日志中心自动化任务日志迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1532 将审计日志中心平台接口日志迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1533 将通知设置规则、通知模板和通知日志迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1534 将安全中心登录日志和 IP 白名单迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1535 将安全中心在线会话、敏感审批和敏感查看日志迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1536 将平台接口状态页迁移到 `TableToolbar` 保存视图范式，并接入客户端筛选和排序
- [x] T1537 将网站维护系统公告和功能开关迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1538 将网站维护版本信息、更新日志和系统参数迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1539 将数据中心备份、恢复、导入和导出任务列表迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1540 将数据中心回收站、数据清理、重复合并、数据字典和系统参数迁移到 `TableToolbar` 保存视图范式，并接入后端排序白名单
- [x] T1541 统一页面头部信息架构，移除正文重复标题和副标题，改为顶部栏标题右侧说明按钮
- [x] T1542 重构后台左侧导航为细分类可折叠菜单，并将界面导航中的 Apple ID 简化为 ID
- [x] T1543 为后台左侧导航一级分类增加语义图标和更强层级样式，区分主分类、子分类和具体页面
- [x] T1544 清理正文顶部无业务价值的分组、阶段和“已接入接口”开发状态标签，仅保留真实操作按钮
- [x] T1545 强化左侧一级导航图标为可识别的彩色语义图标，避免只呈现弱边框占位
- [x] T1546 将左侧导航从三级压缩为两级结构，一级主分类展开后直接显示页面入口
- [x] T1547 将左侧一级导航改为手风琴交互，点开一个主分类时自动收起其它主分类
- [x] T1548 增加右侧工作区页签切换能力，导航打开的页面可在顶部页签间切换并保留页面临时输入状态
- [x] T1549 增加工作区页签显式关闭操作，支持关闭当前、关闭其他和关闭全部
- [x] T1550 优化工作区页签和 Apple ID 财务报表性能，关闭全部时释放旧页面缓存，报表页仅挂载当前可见表格
- [x] T1551 统一后台顶栏刷新、页面刷新注册、非左侧入口路由预加载和实时后台刷新失效协议，避免手动刷新或按钮跳转强制重挂页面
- [x] T1552 固定工作区已打开页签的原始位置，并强化页签关闭操作按钮的视觉层级
- [x] T1553 移除所有列表页通用工具栏底部的默认筛选、显示列和密度状态提示条
- [x] T1554 全站移除列表工具栏的紧凑、标准、宽松密度切换控件
- [x] T1555 将 Apple ID 订单录入客户选择改为模糊搜索，并复用客户管理新增表单支持提交订单时同步创建客户
- [x] T1556 重整 Apple ID 业务设置分类管理和订单录入自动带出逻辑，避免售价、手续费、官方消耗和 Apple ID 匹配重复手填

说明：Phase 15 当前完成 `user_table_views` 持久化表、个人保存视图 API、默认视图唯一规则、通用 `TableToolbar` 组件、日期快捷筛选、批量操作入口、导出入口、列显示配置、保存视图、筛选标签回显和一键清空。第一版已接入模块化占位页、用户管理真实列表、权限管理角色列表、审计日志中心操作日志、敏感查看日志、登录日志、导出日志、权限变更日志、自动化任务日志和平台接口日志、通知设置规则/通知模板/通知日志、安全中心登录日志、在线会话、IP 白名单、敏感审批和敏感查看日志、平台接口状态页、网站维护系统公告、功能开关、版本信息、更新日志和系统参数、数据中心备份/恢复/导入/导出任务、回收站、数据清理、重复合并、数据字典和系统参数、客户管理真实列表、来源平台真实列表、发货模板真实列表、附件中心真实列表、Apple ID 管理真实列表、Apple ID 余额对账真实列表、Apple ID 财务对账/报表、Apple ID 业务设置真实列表、Apple ID 订单真实列表、Apple ID 开通记录真实列表、Apple ID 续费任务真实列表、Apple ID 操作计划真实列表、Apple ID 自动化任务真实列表、兑换码业务设置真实列表、兑换码订单真实列表、兑换码库存真实列表、兑换码报表和售后补发真实列表作为统一范式；更多真实业务列表页面后续按模块逐页迁移复用。

## Phase 3 补充任务 - Apple ID 充值礼品卡代码

- [x] T0320 给 Apple ID 充值记录增加 gift_card_code_encrypted、gift_card_code_hash、gift_card_code_tail 设计
- [x] T0321 实现 Apple ID 充值礼品卡代码加密保存
- [x] T0322 实现 gift_card_code_hash 重复检测
- [x] T0323 实现 gift_card_code_tail 列表展示
- [x] T0324 实现查看完整礼品卡代码权限控制和审计日志
- [x] T0325 明确 Apple ID 充值礼品卡代码不得和兑换码库存混用

## 当前实现进度补充 - Phase 2 公共模块

- [x] T0201 创建 customers 表和基础 CRUD 接口
- [x] T0202 创建 source_platforms 表和基础 CRUD 接口
- [x] T0203 创建 message_templates 表和基础 CRUD 接口
- [x] T0204 给 attachments 增加列表查询和上传权限
- [x] T0205 前端接入客户管理、来源平台设置、发货模板、附件中心真实页面
- [x] T0206 公共模块创建、更新、删除写入 audit_logs
- [x] T0207 增强客户敏感字段查看审批和完整手机号查看日志
- [x] T0208 增强附件业务关联字段和下载权限控制

## 当前实现进度补充 - Phase 3 Apple ID 核心模块

- [x] T0301 创建 apple_accounts 表和 Apple ID 状态枚举
- [x] T0302 实现 Apple ID 基础 CRUD 接口
- [x] T0303 实现 Apple ID 密码、密保、手机号、备用邮箱加密保存
- [x] T0304 实现 Apple ID 列表脱敏展示
- [x] T0305 实现当前余额、余额人民币成本、移动加权平均成本字段
- [x] T0306 实现余额和成本录入时平均成本自动计算
- [x] T0307 实现 Apple ID 手动锁定字段和锁定原因
- [x] T0308 前端接入 Apple ID 管理真实列表和表单
- [x] T0309 实现敏感字段查看权限、敏感访问日志和完整字段查看审计
- [x] T0310 实现 Apple ID 充值记录和消费记录
- [x] T0311 前端接入 Apple ID 充值、消费和余额流水抽屉
- [x] T0312 充值礼品卡代码加密保存、hash 去重、尾号展示
- [x] T0313 实现完整礼品卡代码查看权限和审计日志

说明：Apple ID 敏感字段第一版已实现“权限 + 原因 + 审计 + 敏感访问日志”。审批流已在安全中心具备基础表和接口，后续如需强制审批后才能查看，可在安全策略中接入审批前置校验。

## Phase 16 - 上线缺口盘点与发布准备

- [x] T1601 创建 `docs/ROADMAP_TO_LAUNCH.md`，整理从当前开发状态到正式上线的执行路线图
- [x] T1602 重新运行完整质量门禁 `npm run check`，记录当前基线结果
- [x] T1603 验证生产 Compose 配置 `npm run prod:config:example`
- [x] T1604 验证 API/Admin 生产 Docker 镜像可构建
- [x] T1605 将上线检查清单页面从占位改为真实验收任务页面
- [x] T1606 验证 403、404、系统维护模式页没有死路由或空白页
- [x] T1607 接入维护模式后台全局访问拦截
- [x] T1608 完成 Apple ID 代充业务端到端验收
- [x] T1609 完成兑换码半自动发货端到端验收
- [x] T1610 完成敏感字段查看权限、原因、审计和敏感访问日志回归
- [x] T1611 完成数据库备份和恢复演练
- [ ] T1612 完成 Telegram 真实测试发送
- [x] T1613 准备生产 `.env.production`，确认没有占位密钥和明文敏感信息
- [x] T1614 将生产 Compose 示例校验和 Git 提交前安全检查纳入 GitHub Actions 质量门禁
- [x] T1615 将 API/Admin 生产 Docker 镜像构建纳入 GitHub Actions 质量门禁
- [x] T1616 新增生产 `.env.production` 强随机密钥初始化脚本
- [x] T1617 为本地上线验收增加生产环境变量强制门禁开关 `REQUIRE_PROD_ENV=1`
- [x] T1618 新增上线状态速览脚本 `npm run launch:status`，只读汇总 Phase 16/17/18 缺口、生产环境变量状态和 Git 状态
- [x] T1619 新增手工门禁只读核验脚本 `npm run launch:gates`，统一检查生产 env、Telegram 真实测试状态和上线检查清单
- [x] T1620 新增生产域名安全设置脚本 `npm run prod:env:set-domain`，只更新 `APP_PUBLIC_URL` 和 `CORS_ORIGIN`
- [x] T1621 增强 Git 提交前安全扫描，拦截 Telegram Bot Token 误提交
- [x] T1622 新增 `npm run git:readiness:verbose`，输出首次提交候选文件摘要
- [x] T1623 将上线检查清单手工项纳入 `launch:gates` 阻塞结果，避免 `telegram_test`、`prod_env`、`git_baseline` 被遗漏
- [x] T1624 新增 `npm run launch:checklist`，用于记录上线检查清单手工门禁状态和证据
- [x] T1625 新增 `docs/FIRST_RELEASE_HANDOFF.md`，沉淀首版发布当天交接清单
- [x] T1626 新增 `npm run release:review`，用于首次提交和上线前只读聚合审查
- [x] T1627 新增 `docs/INITIAL_COMMIT_PLAN.md`，沉淀首次 Git 提交范围、排除项和建议提交信息
- [x] T1628 新增 `docs/TELEGRAM_RELEASE_GATE.md`，沉淀 Telegram 真实测试门禁操作和排错流程
- [x] T1629 新增 `npm run prod:env:review` 和 `docs/PRODUCTION_ENV_RELEASE_GATE.md`，用于生产环境变量门禁安全审查
- [x] T1630 新增 `npm run release:ready`，作为正式上线前 strict 发布就绪硬门禁
- [x] T1631 新增 `npm run release:blockers`，输出当前上线阻塞项行动清单

说明：Phase 16 不代表新增业务模块，而是把已经完成的第一版系统推进到可上线状态。Apple ID 真实自动化 Worker、数据中心真实执行器是否进入上线前 P0，取决于第一版上线策略是否允许半自动运营。

验证记录：当前基线已通过 `npm run check`、`npm run prod:config:example`，并使用 `COMPOSE_BAKE=false DOCKER_BUILDKIT=0` 验证 API/Admin 生产镜像可构建；GitHub Actions 已纳入代码质量、生产 Compose 示例、Git 提交前安全检查和 API/Admin 生产 Docker 镜像构建。上线检查清单已接入真实页面和 `system_parameters` 持久化接口，浏览器实测 `/workspace/launch-audit` 可显示 12 个验收项、统计和保存入口。已通过浏览器实际渲染确认 `/403`、`/404`、`/system/maintenance-mode` 均能显示对应页面内容。维护模式已接入公开只读状态接口和前端路由守卫，维护开启时非允许角色会被引导到维护模式页。`npm run acceptance:business` 已通过真实本地 API 验收 Apple ID 代充闭环和兑换码半自动发货闭环，并更新上线检查清单中的 `apple_e2e`、`code_e2e`。`npm run acceptance:security` 已通过真实本地 API 验收 Apple ID 密码、Apple ID 礼品卡代码、兑换码完整码、客户手机号的无权限拦截、查看原因、操作审计和敏感访问日志，并更新上线检查清单中的 `sensitive_audit`。Admin 前端已完成路由级按需加载和 Element Plus 异步组件注册，本轮生产构建最大 JS chunk 约 370.95KB，已消除 500KB chunk 警告。`npm run acceptance:launch` 本地等效上线验收总入口已跑通，串行验证格式、lint、类型检查、27 个 API 测试套件、96 个测试、生产构建、Prisma schema、生产 Compose 示例、业务闭环、安全回归、备份、临时库恢复和 Git 提交前安全检查。本轮备份文件为 `backups/postgres/local/apple_business-20260618-053949.dump`，已恢复到临时数据库 `restore_drill_20260618_053950_19852` 验证关键表数量后清理，其中 `users=4`、`roles=8`、`permissions=117`、`audit_logs=221`、`system_parameters=8`、`apple_accounts=14`、`redeem_codes=13`。`npm run git:readiness` 已确认 Git remote 存在，`.env`、备份、上传文件、构建产物和常见密钥不会进入 Git 候选文件；是否执行首次 commit/push 仍等待用户确认。当前仍存在 `npm audit` 报告的低/中级依赖风险；高危审计门禁通过。

补充验证记录：新增 `REQUIRE_PROD_ENV=1` 强制门禁开关后，`npm run acceptance:launch` 已再次通过本地等效上线验收。生产 `.env.production` 已生成强随机密钥骨架，但 `APP_PUBLIC_URL` 和 `CORS_ORIGIN` 仍为占位域名，因此本地验收将生产环境变量门禁标记为 `pending` 并继续执行；预发布或生产等效环境必须使用 `REQUIRE_PROD_ENV=1 REQUIRE_MANUAL_GATES=1 npm run acceptance:launch` 强制校验。最新备份文件为 `backups/postgres/local/apple_business-20260618-055354.dump`，已恢复到临时数据库 `restore_drill_20260618_055354_21188` 验证关键表数量后清理，其中 `users=4`、`roles=8`、`permissions=117`、`audit_logs=252`、`system_parameters=8`、`apple_accounts=16`、`redeem_codes=16`。

补充验证记录：新增 `npm run launch:status` 作为只读上线状态速览入口，用于在继续开发或上线前快速查看 Phase 16/17/18 未完成项、生产环境变量校验结果和 Git 变更状态。该命令不修改数据库、不发送通知、不启动服务；真实 Telegram 测试发送、真实生产域名和首次 commit/push 仍是外部或人工门禁。

补充验证记录：`npm run launch:status` 已补充首版发布门禁判断，会根据 `FIRST_RELEASE_MODE` 将阻塞项和后续自动化路线图区分展示。在 `semi_auto` 模式下，Phase 17 的 Apple ID 真实 Worker 会显示为 post-launch automation roadmap，不阻断首个内部可运营版本；在 `full_auto` 模式下，这些任务仍会作为上线前阻塞项。

补充验证记录：新增 `npm run launch:gates` 和 `npm run launch:gates:strict`。该脚本只读检查 `.env.production`、`telegram_configs.last_test_status` 和上线检查清单中的 `telegram_test`、`prod_env`、`git_baseline`，不会发送 Telegram、不会写数据库、不会输出明文 token。当前真实 Telegram 测试和真实生产域名仍未完成，因此该脚本会显示 manual gates blocked；预发布或生产等效环境可使用 strict 版本让未通过项返回失败退出码。

补充验证记录：`npm run acceptance:launch` 已纳入 `launch:gates`。本地默认使用非 strict 模式，只展示生产 env 和 Telegram 真实测试门禁状态，不阻断本地等效验收；当设置 `REQUIRE_PROD_ENV=1` 或 `REQUIRE_MANUAL_GATES=1` 时，会执行 `release:ready` 和 `launch:gates:strict`，确保预发布或生产等效验收在真实域名、生产库证据、发布阻塞项或手工门禁未完成时失败退出。

补充验证记录：新增 `npm run prod:env:set-domain`，支持 `--dry-run`、`--app-url`、`--cors-origin` 和 `--env-file`。该脚本用于拿到真实 HTTPS 域名后安全更新 `.env.production`，只改 `APP_PUBLIC_URL` 和 `CORS_ORIGIN`，不会打印或重置生产密钥。

补充验证记录：`npm run git:readiness` 已增强 Telegram Bot Token 扫描，除 `.env`、`.env.production`、备份、上传文件、构建产物和常见云厂商/API 密钥外，也会拦截形如真实 Telegram Bot Token 的内容进入 Git 候选文件。真实 Telegram 配置仍应只保存在数据库加密字段和生产环境中，不应写入代码或文档。

补充验证记录：`npm run launch:gates` 已将上线检查清单中的 `telegram_test`、`prod_env`、`git_baseline` 纳入阻塞结果。清单项只有在状态为 `passed` 时才视为放行；当前这三项仍为 `pending`，因此 non-strict 模式会显示 blocked，strict 模式会返回失败退出码。

补充验证记录：新增 `npm run git:readiness:verbose`，在普通提交前安全检查基础上输出候选文件按顶层目录、扩展名的统计摘要和前 40 个文件样本。该命令便于首次提交前人工审查范围，不会修改文件、不执行提交、不推送远程。

补充验证记录：再次运行 `npm run acceptance:launch` 已通过本地等效上线验收。该流程串行通过 `npm run check`、`npm run prod:config:example`、`npm run acceptance:business`、`npm run acceptance:security`、数据库备份、临时库恢复演练、`npm run launch:gates` 和 `npm run git:readiness`。本次业务验收生成 Apple ID 订单 `90a895ef-ed43-4b5a-b473-089de239f7b1`、兑换码订单 `0a14cf7d-d596-42ab-ab85-6fa4fc0f2e2f`，安全验收覆盖 Apple ID 密码、Apple ID 礼品卡代码、兑换码完整码和客户手机号。最新备份文件为 `backups/postgres/local/apple_business-20260618-133507.dump`，已恢复到临时数据库 `restore_drill_20260618_133508_20016` 验证关键表数量后清理，其中 `users=4`、`roles=8`、`permissions=117`、`audit_logs=345`、`system_parameters=8`、`apple_accounts=22`、`redeem_codes=25`。本地非 strict 模式下生产 env gate 为 `pending`、manual gates 为 `checked-non-strict`；真实生产域名和 Telegram 真实测试仍是首版上线前外部门禁。

补充验证记录：2026-06-18 13:41 PDT 再次运行 `npm run acceptance:launch` 已通过本地等效上线验收。该流程通过格式检查、lint、类型检查、29 个 API 测试套件、158 个测试、前后端生产构建、Prisma schema 校验、高危依赖审计、生产 Compose 示例、业务闭环、安全回归、PostgreSQL 备份、临时库恢复演练、`npm run launch:gates` 和 `npm run git:readiness`。本次业务验收生成 Apple ID 订单 `60df5990-54e6-41cc-97ab-0b284d1a1b95`、Apple ID 开通记录 `234143f1-b736-4f03-9d28-a93728cea786`、兑换码订单 `c3b49542-15c5-467d-b6ad-7bd2f3b290ea`，兑换码重复发货保护返回 `409`。最新备份文件为 `backups/postgres/local/apple_business-20260618-134138.dump`，已恢复到临时数据库 `restore_drill_20260618_134138_11556` 验证关键表数量后清理，其中 `users=4`、`roles=8`、`permissions=117`、`audit_logs=376`、`system_parameters=8`、`apple_accounts=24`、`redeem_codes=28`。当前高危审计门禁通过，但 `npm audit` 仍报告低/中级依赖风险；生产 env、Telegram 真实测试和首次 Git 基线确认仍是首版上线前外部门禁。

补充验证记录：新增 `npm run launch:checklist`，用于在真实 Telegram 测试、真实生产域名校验或 Git 基线确认完成后，记录 `telegram_test`、`prod_env`、`git_baseline` 三个手工门禁项的状态和证据。该脚本支持 `--list` 和 `--dry-run`，写入时会更新 `system_parameters.maintenance_launch_checklist` 并创建 `maintenance.launch_checklist.manual_gate.record` 审计日志；它会拒绝将常见密钥或 Telegram Bot Token 格式写入证据文本。已验证 `npm run launch:checklist -- --list` 和 dry-run 记录命令，不会在未授权情况下把 `git_baseline` 标为通过。

补充验证记录：新增 `docs/FIRST_RELEASE_HANDOFF.md` 作为首版发布当天交接清单，按顺序固化 Git 基线确认、生产域名配置、Telegram 真实测试、严格上线验收、部署烟测和回滚原则。该文档明确 `launch:checklist` 只记录已经真实完成的手工门禁，不用于绕过 `launch:gates`、`prod:env:check` 或 Telegram 真实发送。

补充验证记录：新增 `npm run release:review`，只读聚合输出上线状态、手工门禁、上线检查清单手工项和 Git 候选文件摘要。该命令不会写数据库、不会发送通知、不会 commit/push；用于首次提交授权前和上线当天快速审查当前发布状态。

补充验证记录：新增 `docs/INITIAL_COMMIT_PLAN.md`，基于 `npm run git:readiness:verbose` 当前结果记录首次提交候选范围、必须排除的敏感文件和密钥类型、提交前必跑命令、建议 commit message 以及用户授权后才可执行的 commit/push 命令。当前仍未执行 commit 或 push，`git_baseline` 保持 `pending`。

补充验证记录：新增 `docs/TELEGRAM_RELEASE_GATE.md`，记录 Telegram 上线门禁目标、权限要求、后台入口、配置字段、真实测试发送步骤、`launch:gates` 验证、上线证据记录、常见失败排查和安全禁止项。该文档明确不能直接改数据库伪造 `last_test_status`，不能在未实际收到 Telegram 消息时标记 `telegram_test=passed`。

补充验证记录：新增 `npm run prod:env:review`，只读审查 `.env.production`，输出公开域名和密钥状态摘要但不打印真实密钥；同时新增 `docs/PRODUCTION_ENV_RELEASE_GATE.md`，沉淀真实 HTTPS 域名配置、生产 env 校验、strict 上线验收和 `prod_env` 证据记录流程。当前审查显示 `.env.production` 的密钥已设置为非占位状态，但 `APP_PUBLIC_URL` 和 `CORS_ORIGIN` 仍为 `https://example.com`，且 `FIRST_RELEASE_MODE` 缺失，正式上线前仍需处理。

补充验证记录：新增 `npm run release:ready`，复用 `scripts/release-review.mjs --strict`，在不写文件、不写数据库、不发送通知、不 commit/push 的前提下，强制检查上线状态、`launch:gates:strict`、生产 env 校验、生产 env 审查详情、上线检查清单和 Git 候选文件安全性。当前由于 Telegram 真实测试、生产域名和上线检查清单手工项仍未完成，该命令会按预期返回失败退出码。

补充验证记录：新增 `npm run release:blockers`，只读汇总当前上线阻塞项、负责人、处理动作、验证命令和证据记录命令。当前输出 3 个阻塞项：Telegram real test、Production env、Git baseline；该命令不写文件、不写数据库、不发送通知、不 commit/push，只用于安排下一步处理顺序。

补充验证记录：2026-06-19 已复核 `.env.production`，`npm run prod:env:review` 和 `npm run prod:env:check` 均通过，公开域名为 `https://mairuanjian-admin-lt160f.pages.dev`，密钥只输出状态摘要不打印明文；已通过 `npm run launch:checklist -- --id=prod_env --status=passed` 记录 `prod_env` 证据。`npm run launch:status` 已同步读取上线检查清单，生产 env 已通过并已记录时不再把 T1613 作为首版阻塞项。当前首版阻塞项只剩 Telegram 真实测试。

- [x] T1632 新增生产发布模式安全设置脚本 `npm run prod:env:set-mode`

补充验证记录：新增 `npm run prod:env:set-mode`，用于安全设置 `.env.production` 中的 `FIRST_RELEASE_MODE`。脚本只支持 `semi_auto` 或 `full_auto`，支持 `--dry-run`，不会打印、重置或改动生产密钥。已用 `--dry-run` 验证当前可写入 `semi_auto`，但未实际修改 `.env.production`；`prod:env:review` 仍正确提示 `FIRST_RELEASE_MODE` 缺失，等待真实上线前按手册写入。

补充验证记录：`npm run prod:env:set-mode -- --mode=full_auto` 现在会先用候选 `.env.production` 执行生产环境校验，再把同一候选 env 作为进程环境运行 `scripts/full-automation-readiness.mjs --json`；缺少 Apple 官网 Worker 消费声明、Apple 出口代理或 sing-box、出口国家、生产库可读性、Apple 官网运行时预检、动作/余额合同、真实 smoke 输入、自动化证据或历史 `normal` 官网证据时，都会拒绝写入 `FIRST_RELEASE_MODE=full_auto`。这样不再允许只靠配置项齐全就切全自动；只有完整 `automation:full-ready` 通过后才会写文件。

- [x] T1633 修正 `npm run launch:status` 的 Git 待审查文件统计，避免未跟踪目录只显示顶层条目导致首次提交范围被低估

- [x] T1634 将 `FIRST_RELEASE_MODE` 纳入 `npm run prod:env:check` 硬校验，缺失或不是 `semi_auto/full_auto` 时禁止通过生产环境变量检查

补充验证记录：`npm run prod:env:check` 已将 `FIRST_RELEASE_MODE` 作为必填生产环境变量，且只允许 `semi_auto` 或 `full_auto`。当前 `.env.production` 因缺少 `FIRST_RELEASE_MODE`、`APP_PUBLIC_URL=https://example.com` 和 `CORS_ORIGIN=https://example.com` 会被硬拦截；`release:blockers` 已同步提示先运行 `npm run prod:env:set-mode -- --mode=semi_auto`，再设置真实 HTTPS 域名。

- [x] T1635 增强 `npm run launch:status` 的发布模式来源展示，明确区分 `.env.production` 已配置和从模板 fallback 推断的状态

- [x] T1636 将 API 生产运行时的 `FIRST_RELEASE_MODE` 改为必填，并补充配置校验单测，防止绕过脚本直接启动生产时静默 fallback

- [x] T1637 禁止 `telegram_test`、`prod_env`、`git_baseline` 三个首版 P0 手工门禁被 `waived/豁免` 放行；CLI、发布脚本、后端保存和后台页面已同步收紧

- [x] T1638 增强 `npm run launch:gates` 的清单完整性校验；`telegram_test`、`prod_env`、`git_baseline` 任一缺失也会显示为 missing 并阻塞上线

- [x] T1639 增强 `npm run launch:checklist` 的 `passed` 写入前真实状态校验；生产 env 必须当前通过、Telegram 必须有启用且测试成功配置、Git 基线必须已有提交且工作区干净

- [x] T1640 修正上线手册中的手工门禁记录顺序，避免 `prod_env` 等待 strict acceptance、strict acceptance 又等待 `prod_env=passed` 的循环依赖

- [x] T1641 修正 `npm run launch:status` 的发布模式来源和生产 env 下一步提示；当 `.env.production` 存在但缺少 `FIRST_RELEASE_MODE` 时明确提示字段缺失，并将下一步收敛为先跑 `prod:env:review/check`、记录 `prod_env` 证据，再进入最终 strict 验收
- [x] T1642 修正 `npm run launch:status` 与 `release:blockers` 的手工门禁口径；生产 env 已校验并记录 `prod_env=passed` 后，不再重复提示 T1613 或 prod_env 证据记录
- [x] T1643 调整半自动首发 Telegram 口径；`FIRST_RELEASE_MODE=semi_auto` 时保留通知中心 Bot Token / Chat ID 填写位置，`telegram_test` 可保持 pending 后补，但仍禁止伪造 `passed`

## Phase 17 - 平台接口与自动化增强

- [x] T1701 确认第一版上线策略：半自动运营优先，还是必须全自动发货
- [ ] T1702 接入 Apple ID 真实自动化 Worker
- [x] T1703 将通用平台授权状态页的重新授权占位替换为真实授权流程
- [x] T1704 增强平台接口错误率、调用次数、失败原因和重试记录
- [ ] T1705 完成 Apple 官网状态 Worker 生产联调、出口节点和验证码会话续跑
- [ ] T1706 接入平台签名验签、刷新 token 和真实平台 API Adapter
- [x] T1707 接入兑换码外部平台真实发货 Adapter
- [x] T1708 收口真实能力边界和防伪成功口径
- [x] T1709 将真实能力矩阵接入后台可见页面和防回退检查
- [x] T1710 接入通用平台 OAuth authorization code token exchange
- [x] T1711 接入回收站支持对象的真实软删除恢复
- [x] T1712 接入数据中心重复客户合并真实执行器
- [x] T1713 接入数据中心回收站已恢复记录真实清理执行器
- [x] T1714 接入平台 OAuth refresh token 手动真实刷新
- [x] T1715 接入平台 OAuth 临期刷新和可配置真实 Ping 检查
- [x] T1716 接入平台 API Ping 通用 HMAC-SHA256 请求签名
- [x] T1717 接入平台 OAuth 回调通用 HMAC-SHA256 验签
- [x] T1718 接入 Apple 官网 Worker 生产运行时只读诊断
- [x] T1719 接入 Apple 官网 Worker 检测结果脱敏页面证据回写
- [x] T1720 接入 Apple 官网 Worker 持久化会话目录和一次性人工输入清理
- [x] T1721 接入 Apple ID 高风险动作外部真实执行器桥接
- [x] T1722 接入平台通用业务 API Adapter 桥接
- [x] T1723 接入平台业务 API 多操作模板配置
- [x] T1724 接入平台业务 API payload 模板和回执映射
- [x] T1725 接入平台业务 API 标准操作模板预设
- [x] T1726 接入 Apple 官网 Worker 生产预检脚本和会话目录诊断
- [x] T1727 接入 Apple 高风险动作执行器合同检查
- [x] T1728 拦截平台 Ping / 业务 API 示例域名执行
- [x] T1729 拦截平台 OAuth 授权 / Token 示例域名执行
- [x] T1730 拦截兑换码外部发货 Adapter 示例域名执行
- [x] T1731 在 Apple 官网 Worker 诊断中显示真实生产联调证据
- [x] T1732 收紧平台 OAuth / 业务 API 请求前阻断日志统计，避免未发外部 HTTP 被算作真实请求

说明：Phase 17 属于全自动化增强阶段。如果第一版允许手工导入和半自动发货，可以在生产上线后逐步接入；如果业务要求无人值守自动发货，则必须在正式上线前完成。

补充验证记录：真实能力边界已收口为页面、接口和文档三层一致：Apple ID 余额入口支持可配置真实余额 Worker，缺 Worker 时系统快照仅作参考并转人工；充值、取消订阅、改手机号、改密保、检查续费支持可配置 Apple 动作 Worker，未配置、执行失败或缺官网页面证据时统一转人工/失败；兑换码 `auto` 发货模式必须在锁码后调用真实外部平台发货 Adapter，只有平台成功回执后才确认发货，未配置、示例 URL、超时或失败回执都会写失败状态和通知；平台“测试连接”统一改为“配置检查”，不再暗示订单/发货/退款 API 已通；数据中心人工状态更新禁止写入 `success`，成功只能由真实执行器产生。

补充验证记录：真实能力矩阵已接入后台 `/system/capabilities`，并加入“运维/系统”菜单。页面展示各入口当前是真执行、半自动、系统快照、流程外壳、人工标记或待接入，同时读取 Apple 官网 Worker、Apple 出口节点和平台授权配置状态作为实时证据。`npm run check` 已新增 `check:capability-boundaries`，用于防止后续误删能力矩阵、让 `deliveryMode=auto` 绕过真实外部发货 Adapter、恢复数据中心人工成功按钮或移除人工 success 后端 guard。

补充验证记录：第一版上线策略已固化为“半自动可运营优先”，详见 `docs/LAUNCH_STRATEGY.md`。配置项 `FIRST_RELEASE_MODE=semi_auto` 已写入 `.env.example` 和 `.env.production.example`，并纳入后端环境校验与 `npm run launch:status` 展示。该策略下 Apple ID 真实自动化 Worker 不阻断第一版内部上线；如果改为 `FIRST_RELEASE_MODE=full_auto`，则 T1702、T1703 必须在正式上线前完成。

补充设计记录：Apple ID 官网状态检查已先落地真实 Worker 前置底座，详见 `docs/APPLE_ID_WEB_CHECK_WORKER.md`。后台可批量生成 `check_status` 官网检查任务，后端将 Apple ID `region` 和 Worker 出口 IP 国家分开记录；运维监控新增 Apple 节点配置，订阅 URL 和原始节点配置加密保存到 `system_parameters`，同步后只返回脱敏节点摘要。批量检查会优先按 `gatewayRegion` 从同国家节点池选择候选节点，`APPLE_WEB_CHECK_GATEWAY_REGIONS` 仅作为临时兜底；缺少对应出口 IP 时自动转人工验证。任务接口已补充 `GET /api/apple/automation-tasks/:id/web-check-gateways` 和 `POST /api/apple/automation-tasks/:id/web-check-gateway-attempt`，用于 Worker 获取脱敏候选节点、回写出口国家检测和节点尝试结果；检测失败会标记节点不可用，同国家候选耗尽后转人工。真实 Playwright Worker 第一版代码和 sing-box 配置生成脚本已接入，默认开启，显式设置 `APPLE_WEB_CHECK_WORKER_ENABLED=false` 才关闭；生产 sing-box sidecar 部署、Playwright Chromium 安装、验证码会话续跑和真实 Apple 页面联调仍属于 T1705 的上线前剩余事项。

补充验证记录：Apple 官网 Worker 生产运行时诊断已接入 `GET /api/ops/apple-web-runtime`，后台真实能力矩阵和运维资源状态会展示 Worker 开关、Playwright 包/Chromium runtime、代理或 sing-box 配置、节点数量、超时和批量参数。该接口只读，不触发 Apple 登录或浏览器访问 Apple 官网，不返回订阅 token、代理密码、sing-box API secret 或原始节点串；真实出口 IP 检测仍使用 `npm run apple-web:runtime-check`，生产 Apple 页面联调仍属于 T1705。

补充验证记录：Apple 官网 Worker 明确分类为 `normal`、`need_verify`、`locked`、`password_error` 或 `risk` 时，任务 `resultPayload` 会写入 `applePageEvidence`，包含脱敏后的页面 URL、标题和页面提示摘要。该字段会移除原始 Apple ID、一次性验证码、长数字手机号、URL query/hash、密码和代理密钥，方便后台详情说明“Apple 官网实际提示了什么”，同时避免敏感信息进入任务结果和审计日志。页面无法稳定分类时仍转人工确认，不会伪造官网检测结果。

补充验证记录：Apple ID 状态检测的人工回写也已收紧。`check_status` 只要要写入 `resultStatus` 并创建状态检测记录，就必须提供 `resultPayload.applePageEvidence`、检测时间和 Apple 官方页面 URL；后台“回写成功”模板会要求填写官网页面 URL、标题和页面摘要。缺少官网页面证据时后端拒绝写入，不能再用 `{ "resultStatus": "normal" }` 这类 JSON 把随便输入的 Apple ID 标记正常。

补充验证记录：Apple 官网 Worker 已改为使用 Playwright `launchPersistentContext`，按账号和出口国家写入 `APPLE_WEB_CHECK_SESSION_DIR` 下的独立持久化浏览器资料目录，用于验证码、设备确认后的官网会话接力。后台人工输入验证码/CAPTCHA 时会写入一次性加密任务输入，并附带 `expiresAt`，默认 5 分钟有效；Worker 消费一次后调用 `clearManualInput` 清除明文值，只保留输入类型、长度、提交时间、消费时间等脱敏元数据。该能力仍不代表 T1705 已完成，生产 Apple 页面联调、出口节点稳定性和真实验证码续跑验收仍需要在线上用测试账号验证。

补充验证记录：Apple 官网 Worker 生产预检已增强。`npm run apple-web:runtime-check` 现在会使用 `launchPersistentContext` 创建临时浏览器资料目录，验证 `APPLE_WEB_CHECK_SESSION_DIR` 父目录可写、Playwright Chromium 可启动、代理/sidecar/出口国家配置和出口 IP 国家；追加 `-- --strict --apple-login-page` 时还会真实打开 Apple 登录页但不输入账号密码，任何缺代理、缺 sing-box、缺期望国家、出口国家不匹配、会话目录不可写或 Apple 登录页不可达都会使命令失败。后台 `GET /api/ops/apple-web-runtime` 和真实能力矩阵也新增 `session_dir` 会话目录诊断。该预检只证明生产前置条件和 Apple 登录入口可达，不代表已完成测试账号登录、验证码接力或状态识别联调，因此 T1705 仍需线上测试账号验收后才能关闭。

补充验证记录：Apple ID 高风险动作已接入外部真实执行器桥接。配置 `APPLE_ACTION_WORKER_COMMAND` 后，`topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 任务会通过 stdin 把任务上下文和解密后的 Apple 登录信息交给外部命令，stdout 只接受 `success`、`manual_required`、`failed` 三种结果；只有 `success` 且 `resultPayload.applePageEvidence` 包含任务类型、Apple 官方页面 URL、完成时间和页面动作摘要时才写任务成功，`manual_required` 会转人工，命令失败、超时、退出码非 0、返回无效 JSON 或缺少官网页面证据都不会伪造成功。后台人工回写这些高风险动作的成功结果时同样必须带官网页面证据。系统会对执行器返回的 message/resultPayload 做 Apple ID、密码、验证码等敏感值脱敏。该桥接仍不代表 T1702 完成，生产前还需要逐项实现并验收真实 Apple 页面动作适配器。

补充验证记录：Apple 高风险动作执行器已补合同检查。`npm run apple-action:contract-check` 会读取 `APPLE_ACTION_WORKER_COMMAND`、`APPLE_ACTION_WORKER_ARGS` 和 `APPLE_ACTION_WORKER_TIMEOUT_MS`，向外部命令 stdin 发送 `contractCheck=true` 的合成任务，校验进程能启动、退出码为 0、stdout 是 JSON 对象、`status` 只为 `success` / `manual_required` / `failed`；如果执行器返回 `success`，还会强制校验 `resultPayload.applePageEvidence` 含受支持动作类型、Apple 官方页面 URL、有效时间戳和动作摘要。未配置命令时普通模式只返回 warning；`-- --strict` 或 `APPLE_ACTION_WORKER_STRICT=true` 会失败，用作生产门禁。该检查不会把真实 Apple ID、密码或验证码传给执行器，也不代表 Apple 充值、取消订阅、手机号、密保和续费页面动作已经逐项联调完成，因此 T1702 仍需真实测试账号验收后才能关闭。

补充验证记录：平台接口状态已基于最近 30 天 `platform_sync_logs` 统计调用次数、失败请求数、失败日志数、最近失败时间、重试记录数、最近重试时间和加权错误率；错误率按失败请求数 / 总请求数计算，不再使用简单日志平均值。前端平台接口状态页已补充对应列展示、列配置和排序能力。

补充验证记录：平台授权配置底座已接入 `GET/POST /api/ops/platforms/:platform/authorization`，支持保存 `appKey`、`appSecret`、`accessToken`、`refreshToken`、`tokenExpiresAt`、店铺名称、授权范围、真实 Ping URL、Ping 方法、Ping 鉴权方式、Ping 签名方式、OAuth 回调签名方式、签名来源、签名名和时间戳名。敏感字段使用字段加密服务保存到 `system_parameters` 的 `platform_auth` 分组，平台状态页只展示是否配置和尾号，保存动作写审计日志和平台接口日志。真实 OAuth 授权跳转和通用 authorization code 换 Token 已接入；平台专用签名差异、真实订单/发货/退款接口仍属于 T1706。

补充验证记录：平台 OAuth 发起/回调已接入 `POST /api/ops/platforms/:platform/oauth/start` 和 `GET /api/ops/platforms/:platform/oauth/callback`。当前支持保存授权地址、Token 地址、回调地址、Client ID 参数名，发起授权时生成 state 并写入 10 分钟有效的 `platform_oauth_state` 参数；回调时可选先做 HMAC-SHA256 验签，再校验 state，校验通过后按标准 `authorization_code` 流程调用已保存的 `tokenUrl`，成功后加密保存 `accessToken`、可选 `refreshToken`、有效期和 scope，失败则写入 `oauth_token_exchange` 或 `oauth_callback` 失败日志并返回失败状态。平台业务 API Adapter 和平台专用签名差异仍需继续补齐。

补充验证记录：平台授权状态页的重新授权占位已替换为真实授权配置流程。后台 `/system/platform-status` 的“授权配置”按钮会打开配置弹窗，支持保存 OAuth 授权地址、Token 地址、回调地址、Client ID 参数名、scope 和敏感凭据；“发起 OAuth”会调用真实 `/api/ops/platforms/:platform/oauth/start` 生成 state 和授权跳转；平台回调后由 `/api/ops/platforms/:platform/oauth/callback` 校验 state 并真实换 token。旧 `/reauthorize` 接口仅保留兼容审计入口，不再作为新版页面的主流程。

补充验证记录：平台 OAuth refresh token 已接入手动真实刷新。`POST /api/ops/platforms/:platform/oauth/refresh` 会读取已加密保存的 `refreshToken`、`appKey`、可选 `appSecret` 和 `tokenUrl`，按标准 `grant_type=refresh_token` 调用平台 token endpoint；成功后加密保存新 `accessToken`、可选新 `refreshToken`、有效期和 scope，失败则写入 `oauth_token_refresh` 失败日志并返回失败状态。平台专用签名差异和订单/发货/退款业务 API Adapter 仍需继续补齐。

补充验证记录：平台 OAuth 临期刷新和真实 Ping 检查已接入。授权配置新增 `apiPingUrl`、`apiPingMethod`、`apiAuthMode`；`POST /api/ops/platforms/:platform/test-connection` 在配置 Ping URL 后会真实请求外部平台 API，失败、超时或返回 `success:false` / `ok:false` / `status:error` 会写失败日志，不会把“配置存在”当作 API 已通。检查前若 OAuth Token 已过期、24 小时内到期或缺少 access token 且保存了 refresh token，会先真实调用 tokenUrl 刷新；`POST /api/ops/platforms/oauth/refresh-expiring` 可批量刷新临期 Token，返回逐项成功/失败统计。该能力只证明 Ping URL 可访问，不代表订单、发货、退款业务 API 已全部接通。

补充验证记录：平台 API Ping 通用签名已接入。授权配置新增 `apiSignatureMode`、`apiSignatureHeader`、`apiTimestampHeader`，选择 `hmac_sha256` 后会使用已加密保存的 App Secret 生成请求签名和时间戳头；签名原文为 `METHOD + path/query + timestamp + bodySha256`，签名值不会写日志。缺少 App Secret 时检查直接失败，不会冒充已签名请求成功。该能力覆盖通用 HMAC-SHA256 平台，平台专用签名算法和订单/发货/退款业务 API Adapter 仍属于 T1706 剩余工作。

补充验证记录：平台 OAuth 回调通用验签已接入。授权配置新增 `callbackSignatureMode`、`callbackSignatureLocation`、`callbackSignatureName`、`callbackTimestampName`，选择 `hmac_sha256` 后，`GET /api/ops/platforms/:platform/oauth/callback` 会先从 Header 或 Query 读取签名和时间戳，使用已加密保存的 App Secret 校验 `GET + platform + timestamp + sorted query` 的 HMAC-SHA256；签名缺失、签名不匹配、时间戳超过 5 分钟或缺少 App Secret 时会直接失败并写 `oauth_callback` 失败日志，不会继续换 token。该能力覆盖通用 HMAC-SHA256 回调，平台专用签名算法和订单/发货/退款业务 API Adapter 仍属于 T1706 剩余工作。

补充验证记录：平台通用业务 API Adapter 桥接已接入。授权配置新增 `businessApiUrl`、`businessApiMethod`、`businessApiSyncType`，后台平台状态页可见当前配置并提供确认后的真实业务 API 调用；后端 `POST /api/ops/platforms/:platform/business-api` 会复用 OAuth 临期刷新、Bearer/x-api-key 鉴权和 HMAC-SHA256 请求签名，按外部平台 HTTP 状态和回执字段写入 `platform_sync_logs` 成功或失败。业务 API URL 未配置、Token/Secret 缺失、HTTP 失败或平台返回 `success:false` / `ok:false` / 失败状态 / 非成功 code 时都不会伪造成功。该通用桥接仍不代表所有平台订单、发货、退款字段已逐一适配，平台专用 payload/回执模板仍属于 T1706 剩余工作。

补充验证记录：平台业务 API Adapter 已支持多操作模板。授权配置新增 `businessApiOperations`，每个模板包含 `code`、`name`、`method`、`url`、`syncType`，后台平台状态页可编辑 JSON 模板并在调用前选择具体操作；后端会按 `operation` 选择订单同步、发货回传、退款查询等不同外部接口，仍复用 Token 刷新、鉴权、HMAC 签名和失败回执判定。未配置所选操作时会写失败，不会退回成默认成功。该能力仍需要按实际平台文档补齐平台专用 payload 模板和回执字段映射后，才能把 T1706 完整关闭。

补充验证记录：平台业务 API 操作模板已支持 `payloadTemplate` 和回执字段映射。`payloadTemplate` 可使用 `{{payload.xxx}}`、`{{metadata.xxx}}`、`{{platform}}`、`{{operation}}`、`{{syncType}}`、`{{now}}` 生成平台要求的请求体；回执可用 `responseSuccessPath`、`responseCodePath`、`responseSuccessValues`、`responseSuccessCodes`、`responseFailureValues`、`responseFailureCodes`、`responseMessagePath` 按平台字段判断成功失败。即使 HTTP 200，只要映射字段不是成功值，也会写 `failed`，不会伪造成成功。该能力仍需要按具体平台文档沉淀常用模板并做真实平台联调，才能把 T1706 完整关闭。

补充验证记录：平台状态页已新增业务 API 标准操作模板预设。后台“授权配置”弹窗可以一键“填入标准模板”，补齐 `order_sync`、`delivery_push`、`refund_query` 三类常见操作，并带 `payloadTemplate`、`responseCodePath`、成功码和消息字段示例；已有同 `code` 的平台自定义模板不会被覆盖。预设中的 URL 和字段仍是占位示例，必须按真实平台文档改成平台接口地址、字段名、签名规则和成功码后再保存联调，不能把预设本身当成某个平台已真实接通。

补充验证记录：平台 Ping 和业务 API 已补示例域名执行拦截。`POST /api/ops/platforms/:platform/test-connection` 与 `POST /api/ops/platforms/:platform/business-api` 会在发起 HTTP 前检查 `example.com`、`example.net`、`example.org` 及其子域名；仍是示例占位 URL 时直接返回 `warning`、写入失败平台接口日志，并记录 `placeholder_api_ping_url` 或 `placeholder_business_api_url`。后台标准模板仍可作为草稿保存，但示例 URL 不能测试成功，也不会被误当成真实平台已接通。

补充验证记录：平台 OAuth 授权和 Token 执行路径已补示例域名拦截。`POST /api/ops/platforms/:platform/oauth/start` 会在创建 state 前检查授权地址和 Token 地址，仍是示例域名时写 `oauth_start` 失败日志并拒绝生成可打开的授权链接；OAuth callback 换 Token 和手动/临期 refresh Token 会在请求 token endpoint 前拦截示例域名，写 `oauth_token_exchange` 或 `oauth_token_refresh` 失败日志，不会请求示例 token endpoint，也不会把示例 OAuth 流程伪造成已授权。

补充验证记录：平台状态页“授权”按钮已从兼容占位 `reauthorize` 流程改为优先发起真实 OAuth。点击平台行授权时，前端先读取当前授权配置；若为 OAuth 且已配置 App Key、授权 URL 和 Token URL，会直接调用 `POST /api/ops/platforms/:platform/oauth/start` 生成真实授权跳转，平台回调后继续走真实 token exchange；配置不完整或非 OAuth 模式时打开授权配置弹窗并提示补齐配置。后端 `POST /api/ops/platforms/:platform/reauthorize` 仍作为兼容接口保留，但后台主按钮不再调用它，避免把“记录重新授权请求”误当成真实授权。

补充验证记录：回收站恢复已从“仅标记处理”改为支持对象真实恢复。`POST /api/data/recycle-bin/:id/restore` 现在会在事务内恢复支持的软删除业务对象，成功后再写入回收站 `restoredAt`；当前支持客户、来源平台、Apple ID、Apple ID 来源渠道、Apple 服务、官方价格来源、兑换码业务、发货模板、通知规则、通知模板和 Telegram 配置。不支持对象、缺少 `objectId`、业务对象不存在或业务对象未删除时会失败，不会伪造恢复成功。

补充验证记录：重复合并已补真实客户合并执行器。`POST /api/data/duplicate-merge-jobs` 当前只允许创建客户重复合并任务，必须提交主客户 ID 和至少一个重复客户 ID；`POST /api/data/duplicate-merge-jobs/:id/execute` 只支持 `customers` / `customer` 模块，会在事务内把重复客户关联的 Apple 订单、开通记录、售出 Apple ID、续费任务、Apple ID 操作计划项和自动化任务迁移到主客户，再软删除重复客户，并按真实影响数量写入 `success`；其他模块没有执行器时在创建/执行阶段都会拒绝。数据清理仍需要后续真实执行器。

补充验证记录：数据清理已补第一类低风险真实执行器。`POST /api/data/cleanup-jobs/:id/execute` 当前只支持 `recycle_bin` 模块，只会删除已经恢复过的回收站台账记录，未恢复记录以及客户、订单、Apple ID 等业务表数据不会被批量删除；其他清理模块没有执行器时拒绝执行。更多清理类型仍需要后续 dry-run、影响预览和真实执行器。

补充验证记录：数据清理已补第二类低风险真实执行器。`POST /api/data/cleanup-jobs/:id/execute` 现在支持 `active_sessions` 模块，只会删除 `expiresAt < now()` 的过期后台登录会话；未过期会话、用户账号、客户、订单、Apple ID 和兑换码等业务表不会被删除。后台数据中心创建清理任务时可以选择“过期登录会话”，执行确认弹窗会明确真实影响范围；`cleanupScope.expiredOnly=false` 会被后端拒绝，避免把会话清理扩展成未过期会话或业务数据清理。

- [x] T1793 数据清理补已读通知日志真实执行器

补充验证记录：`POST /api/data/cleanup-jobs/:id/execute` 现在支持 `notification_logs` 模块，只会删除 `readAt < cutoff` 且已读的通知日志，默认保留 180 天，后端要求 `readOnly=true` 且 `retentionDays` 必须在 30 到 3650 天之间。未读通知、用户账号、客户、订单、Apple ID、兑换码和业务表不会被删除；后台数据中心创建清理任务时可以选择“已读通知日志”，执行确认弹窗会明确真实影响范围。其他清理模块仍没有执行器时拒绝执行，不能伪装清理成功。

- [x] T1794 数据清理补只读影响预览

补充验证记录：数据中心任务创建路径已收紧，备份、恢复、导入、导出、清理和重复合并的新建接口只能创建 `pending` 任务，不能通过 `POST` 直接写 `success`、`failed`、`running` 或 `cancelled` 来伪造执行结果。`POST /api/data/cleanup-jobs` 只允许创建 `recycle_bin`、`active_sessions`、`cron_job_logs`、`notification_logs`、`platform_sync_logs`、`error_logs`、`data_import_files`、`data_exports` 八类已有真实预览/执行器的任务；`POST /api/data/duplicate-merge-jobs` 只允许创建客户重复合并任务，后台页面也改为只选“客户”模块，不再保留“其他模块只做任务台账”的入口。

补充验证记录：新增 `GET /api/data/cleanup-jobs/:id/preview`，当前支持 `recycle_bin`、`active_sessions`、`cron_job_logs`、`notification_logs`、`platform_sync_logs`、`error_logs`、`data_import_files`、`data_exports` 八类已有真实执行器的清理任务。预览接口只按同一安全范围执行 `count` 并返回 `estimatedAffectedCount`，不会更新任务状态、不会调用 `deleteMany`、不会删除文件、不会把任务伪装为成功；不支持的清理模块会拒绝预览。后台数据中心清理任务列表已新增“预览影响”按钮，点击“执行清理”前也会先读取只读预览数量再弹确认框。

- [x] T1795 数据清理补过期导出文件真实执行器

补充验证记录：`POST /api/data/cleanup-jobs/:id/execute` 现在支持 `data_exports` 模块，只会处理 `status=success`、`filePath` 存在且 `downloadExpiresAt < now()` 的过期导出任务；执行时会真实删除对应导出文件，并把导出任务改为不可下载，不会删除未过期导出文件、客户、订单、Apple ID、兑换码或其他业务表数据。`cleanupScope.expiredOnly=false` 或 `deleteFiles=false` 会被后端拒绝；后台数据中心创建清理任务时可以选择“过期导出文件”，执行前会先走只读影响预览。

- [x] T1796 数据清理补过期导入文件真实执行器

补充验证记录：`POST /api/data/cleanup-jobs/:id/execute` 现在支持 `data_import_files` 模块，只会处理 `status in success/failed/cancelled`、`finishedAt` 早于保留期且仍有 `filePath` 或 `errorReport` 的通用导入任务；执行时会真实删除 `DATA_IMPORT_DIR` 内的导入源文件和 `DATA_IMPORT_ERROR_DIR` 内的错误报告，并把对应导入任务的文件字段置空。默认保留 30 天，`cleanupScope.finishedOnly=false`、`deleteFiles=false` 或 `retentionDays < 30` 会被后端拒绝；不会删除导入成功结果、客户、来源平台、Apple ID、兑换码或其他业务表数据。后台数据中心创建清理任务时可以选择“过期导入文件”，执行前会先走只读影响预览。

- [x] T1797 数据清理补旧平台接口日志真实执行器

补充验证记录：`POST /api/data/cleanup-jobs/:id/execute` 现在支持 `platform_sync_logs` 模块，只会按 `createdAt` 清理超过保留期的平台接口日志；默认保留 365 天，后端要求 `cleanupScope.oldOnly=true` 且 `retentionDays >= 180`，避免删除近期平台联调、OAuth、Ping、业务 API 和外部发货证据。该执行器不会删除平台授权配置、接口模板、当前联调配置、订单、兑换码、Apple ID 或其他业务表数据；后台数据中心创建清理任务时可以选择“旧平台接口日志”，执行前会先走只读影响预览。

- [x] T1798 数据清理补旧运维日志真实执行器

补充验证记录：`POST /api/data/cleanup-jobs/:id/execute` 现在支持 `cron_job_logs` 和 `error_logs` 模块，分别只按 `createdAt` / `occurredAt` 清理超过保留期的定时任务日志和系统错误日志。默认保留 365 天，后端要求 `cleanupScope.oldOnly=true` 且 `retentionDays >= 180`；不会删除任务配置、当前任务状态、运维配置、当前告警、用户账号、订单、兑换码、Apple ID 或其他业务表数据。后台数据中心创建清理任务时可以选择“旧定时任务日志”和“旧错误日志”，执行前会先走只读影响预览。

补充验证记录：兑换码外部平台真实发货 Adapter 已接入。来源平台可配置发货接口 URL、鉴权方式和加密保存的 Access Token；`POST /api/codes/orders/:id/deliver-external` 会解密锁定兑换码并真实 HTTP POST 到外部接口，只有接口返回成功才复用已发货事务把订单和兑换码写为已发货。接口失败、超时或返回失败字段时会写发货失败日志、平台接口日志和订单失败状态，不会伪造成功。`deliveryMode=auto` 已接入受限真实自动外部发货：`match-code` 锁码成功后立即调用同一个真实 Adapter；未配置、示例 URL、超时或失败回执会写订单失败状态和失败通知，不会伪装已发货。后续继续补队列重试、限流和逐平台字段映射。

补充验证记录：兑换码外部平台发货成功条件已收紧。外部发货接口即使返回 HTTP 200，也必须在 JSON 回执中提供明确业务成功证据，例如 `success:true`、`ok:true`、`status/deliveryStatus/result=success|ok|completed|delivered` 或 `code=0/200/ok/success`，才会确认发货；空 JSON、纯文本、未知结构、缺少成功字段或失败码都会写入失败状态和日志，不能再仅凭 200 响应把订单和兑换码标记为已发货。

补充验证记录：兑换码外部发货 Adapter 已补示例域名执行拦截。来源平台仍可保存 `example.com`、`example.net`、`example.org` 及其子域名作为草稿 URL，但 `POST /api/codes/orders/:id/deliver-external` 会在解密完整兑换码和发起 HTTP 请求前拦截，写入 `placeholder_code_delivery_endpoint_url` 平台接口失败日志、`requestCount=0` 和审计日志，不会把示例配置当成真实平台发货尝试，也不会修改订单为已发货。

- [x] T1792 兑换码外部发货补受控真实重试

补充验证记录：来源平台外部发货 Adapter 新增 `retryMaxAttempts` 和 `retryDelayMs` 配置，后台“发货接口”弹窗可见并可保存当前策略。`deliver-external` 会对网络错误、超时、HTTP 408、429、5xx 做最多 5 次受控真实请求；平台明确失败、HTTP 200 但缺少成功证据、失败码或未知回执不会重试成成功，仍会写失败状态。平台接口日志记录真实 `requestCount`、`requestAttempts`、重试上限和间隔；订单和兑换码仍然只有在最终平台回执带明确成功证据时才确认已发货。后续仍需补队列化异步重试、限流和各平台专用字段映射。

- [x] T1748 售后补发接入真实外部平台补发 Adapter

补充验证记录：售后补发新增 `POST /api/codes/after-sales/:id/deliver-external`。`reissue` 仍只是生成补发内容、锁定新码和写待确认发货日志；`deliver-external` 只处理已生成补发码且仍待处理的售后单，会复用来源平台外部发货 Adapter 真实 HTTP POST 补发兑换码。示例 URL 会在解密完整兑换码和发起请求前被拦截；只有外部平台 HTTP 成功且回执带明确业务成功证据时，才把售后单写为 `completed` 并把补发发货日志改为 `success`。接口失败、超时、空 JSON、纯文本、未知结构或缺成功字段时只写发货失败日志、`platform_sync_logs.syncType=code_after_sale_reissue_external` 和审计日志，不会伪造成售后完成；后台售后补发页新增“外部补发”按钮，并保留“人工确认完成”作为线下已发出的兜底入口。

补充验证记录：Apple 官网 Worker 运行时诊断已补生产联调证据。`GET /api/ops/apple-web-runtime` 会只读查询最近 `check_status` 成功任务，只有 `resultPayload.source=apple_web_worker` 且带脱敏 `applePageEvidence` 的真实 Worker 回写，才把 `production_verification` 标记为正常并展示最近任务 ID、检测时间和页面证据摘要；没有这类任务时显示待验收，不能把 Worker 开关、Playwright 可用或节点已配置误认为 T1705 已完成。

- [x] T1732 Apple 高风险动作 Worker 运行时诊断补生产动作证据

补充验证记录：Apple 高风险动作执行器已补运行时诊断。`GET /api/ops/apple-action-runtime` 会只读展示 `APPLE_ACTION_WORKER_COMMAND` 是否配置、`APPLE_ACTION_WORKER_ARGS` 是否能解析、合同检查提示、支持的任务类型和超时配置；生产动作证据只从最近 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 成功任务中读取 `resultPayload.source=apple_action_worker`、`workerStatus=success` 且带 `applePageEvidence` 的真实执行器回写。没有这类任务时后台真实能力矩阵会显示待验收，不能把脚本已配置、合同检查通过或缺官网页面证据的 success 回写误认为 Apple 充值、取消订阅、改手机号、改密保和续费检查已逐项真实执行完成。该诊断不会触发 Apple 登录、不会执行高风险动作、不会解密 Apple ID 密码。

- [x] T1733 Apple ID 余额查询接入真实余额 Worker 桥接

补充验证记录：Apple ID `check_balance` 已从纯系统快照扩展为可配置真实余额执行器。未配置 `APPLE_BALANCE_WORKER_COMMAND` 时只保留 `resultPayload.source=system_snapshot` 的系统余额快照并转人工/待配置 Worker，不再把快照写成成功；配置后批量余额查询会创建 queued 任务，执行时把 Apple ID、解密密码、账号地区、币种、系统余额快照和任务输入 payload 通过 stdin 交给外部余额 Worker。只有 Worker 返回 `success` 且 `resultPayload.balance` 或 `resultPayload.realTimeBalance` 是非负 Decimal 字符串，才写 `source=apple_balance_worker` 并标记成功；`manual_required` 会转人工，失败、超时、退出码非 0、stdout 无效或缺少合法余额值都不会伪造成功。余额查询结果只用于核对差异，不会直接修改 Apple ID 系统余额或成本。

- [x] T1734 Apple ID 余额 Worker 合同检查补生产门禁

补充验证记录：Apple ID 余额 Worker 已补合同检查。`npm run apple-balance:contract-check` 会读取 `APPLE_BALANCE_WORKER_COMMAND`、`APPLE_BALANCE_WORKER_ARGS`、`APPLE_BALANCE_WORKER_TIMEOUT_MS` 和 `APPLE_BALANCE_WORKER_STRICT`，向外部命令 stdin 发送 `contractCheck=true` 的合成 `check_balance` 任务，校验进程能启动、退出码为 0、stdout 是 JSON 对象、`status` 只为 `success` / `manual_required` / `failed`；如果返回 `success`，还会强制校验 `resultPayload.balance` 或 `resultPayload.realTimeBalance` 是非负 Decimal 字符串，并校验 `resultPayload.applePageEvidence` 是否包含 Apple 官方页面 URL、有效检测时间和页面摘要。未配置命令时普通模式只返回 warning；`-- --strict` 或 `APPLE_BALANCE_WORKER_STRICT=true` 会失败，用作生产门禁。该检查不会使用真实 Apple ID，也不代表 Apple 官网余额页面已经完成真实登录联调。

- [x] T1740 Apple 余额 Worker 运行时诊断补生产余额证据

补充验证记录：Apple ID 余额 Worker 已补后台运行时诊断。`GET /api/ops/apple-balance-runtime` 会只读展示 `APPLE_BALANCE_WORKER_COMMAND` 是否配置、`APPLE_BALANCE_WORKER_ARGS` 是否能解析、合同检查提示、支持的任务类型和超时配置；生产余额证据只从最近 `check_balance` 成功任务中读取 `resultPayload.source=apple_balance_worker`、`resultPayload.balance` 或 `resultPayload.realTimeBalance` 是非负 Decimal 字符串且带 `applePageEvidence` 的真实执行器回写。没有这类任务时后台真实能力矩阵会显示待验收，不能把系统余额快照、缺官网页面证据的 success、脚本已配置或合同检查通过误认为 Apple 官网实时余额已经完成。该诊断不会触发 Apple 登录、不会启动余额 Worker、不会解密 Apple ID 密码。

补充验证记录：Apple ID 余额 Worker 成功回写已收紧为必须带官网页面证据。Worker 返回 `success` 但缺少 Apple 官方页面 URL、检测时间或页面摘要时，任务会写 `failed` 和 `apple_balance_worker_evidence_missing`，不会再仅凭一个余额数字显示为官网实时余额成功。

- [x] T1735 平台业务 API 模板缺失变量执行前拦截

补充验证记录：平台业务 API 操作模板已补模板变量门禁。`POST /api/ops/platforms/:platform/business-api` 在渲染 `payloadTemplate` 后、发起外部 HTTP 前，会检查 `{{payload.xxx}}`、`{{metadata.xxx}}`、`{{platform}}`、`{{operation}}`、`{{syncType}}`、`{{now}}` 等模板变量是否能解析出非空值；缺失、为空或路径不存在时直接写 `platform_sync_logs.status=failed` 和 `metadata.reason=business_api_template_missing_values`，返回 `warning`，不会刷新 Token、不会签名，也不会把错误请求体发给真实平台。该能力减少模板配置错误导致的“看似调用了平台、实际请求体无效”风险，但具体平台的 URL、字段名、签名规则和成功码仍必须按平台文档逐项联调，T1706 仍未关闭。

补充验证记录：平台状态统计已排除授权配置保存日志。`authorization_config` 只表示后台保存了授权配置，不再作为平台接口真实执行证据，也不计入平台状态页的调用次数、失败请求数或错误率；如果只保存了配置但没有真实 Ping、OAuth 刷新/回调或业务 API 调用，状态页会显示待验证，不会把“保存配置成功”冒充为平台 API 已接通。

- [x] T1736 平台业务 API 回执字段缺失不得按 HTTP 200 成功

补充验证记录：平台业务 API 回执映射已补严格校验。操作模板一旦配置 `responseSuccessPath` 或 `responseCodePath`，外部平台即使返回 HTTP 200，也必须在回执 JSON 中返回对应字段且值匹配成功值；字段缺失、为空、路径不符或值不在 `responseSuccessValues` / `responseSuccessCodes` 内，都会写 `platform_sync_logs.status=failed`，返回 `error`，不会把结构不符合预期的 200 响应伪造成业务成功。该能力覆盖通用回执判定，真实平台仍需按接口文档配置正确字段路径和成功码。

- [x] T1737 平台业务 API GET 操作模板真实附加 query 参数

补充验证记录：平台业务 API GET 操作模板已补真实参数传递。`businessApiOperations.method=GET` 时，后端会把 `payloadTemplate` 渲染结果编码追加到业务 API URL query string，保留原 URL 已有 query，并且不会发送 GET body；HMAC 签名会使用追加 query 后的最终 URL，避免签名和实际请求不一致。这样订单查询、退款查询等 GET 平台接口不会再出现“模板渲染了但参数没带出去”的半执行问题。

- [x] T1738 平台业务 API HTTP 200 必须有业务成功证据

补充验证记录：平台业务 API 默认成功判定已收紧。未配置 `responseSuccessPath` 或 `responseCodePath` 时，外部平台即使返回 HTTP 200，也必须在回执中提供标准成功证据，例如 `success:true`、`ok:true`、`status:success/ok/completed` 或 `code:0/200/ok/success`；空 JSON、纯文本、未知结构或没有成功字段的 200 响应都会写 `platform_sync_logs.status=failed`，返回 `error`，不会再把“HTTP 层成功”伪造成订单同步、发货回传或退款查询业务成功。

- [x] T1739 Apple 官网节点订阅当前设置主页面可见

补充验证记录：运维监控 Apple 节点页已把当前脱敏订阅 URL、订阅来源、保存时间、上次同步、可用/总节点、国家分组和同步状态直接展示在主页面，不需要打开配置弹窗才能确认“订阅是否已经保存”。配置弹窗仍只接收新订阅 URL，不回填真实订阅链接；后台和接口只展示脱敏 URL，不泄露 token、代理密码或原始节点串。同步失败时保存结果仍保留，页面会显示“订阅已保存，尚未同步出节点”或“已同步节点，但暂无可用节点”等状态，避免把保存成功误解成生产节点可用。

- [x] T1741 平台 Ping 和业务 API 支持可配置 HMAC 签名原文

补充验证记录：平台接口签名已从固定四段式扩展为可配置签名原文模板。平台授权配置新增 `apiSignaturePayloadTemplate` 和 `apiSignatureDigestEncoding`，Ping 与业务 API 共用同一套 HMAC-SHA256 签名构造，支持 `{{method}}`、`{{pathWithQuery}}`、`{{timestamp}}`、`{{body}}`、`{{bodyHash}}`、`{{bodyHashBase64}}`、`{{platform}}`、`{{operation}}`、`{{syncType}}`、`{{appKey}}`、`{{accessToken}}`、`{{shopName}}` 等变量，并支持 `hex` / `base64` 摘要。留空时仍使用原有 `method + pathWithQuery + timestamp + bodyHash` 默认签名；模板变量无效会在请求外部平台前失败并写 `platform_sync_logs.metadata.reason=api_signature_template_invalid`，不会把错误签名发给平台。该能力补齐通用平台签名差异的一部分，但 T1706 仍需按真实平台文档配置具体 URL、字段、成功码并逐平台联调后才能关闭。

- [x] T1742 平台业务 API 支持操作级请求头模板

补充验证记录：平台业务 API 操作模板新增 `requestHeadersTemplate`，可按真实平台文档为订单同步、发货回传、退款查询等操作生成自定义请求头，例如 `x-app-key`、`x-shop-name`、`x-idempotency-key` 或自定义 token 头。请求头模板支持 `{{payload.xxx}}`、`{{metadata.xxx}}`、`{{platform}}`、`{{operation}}`、`{{syncType}}`、`{{now}}`、`{{appKey}}`、`{{accessToken}}`、`{{shopName}}` 等变量；变量缺失会在请求外部平台前失败并写 `business_api_header_template_missing_values`，请求头名非法或值不是标量会写 `business_api_header_template_invalid`，不会把错误请求头发给平台。平台同步日志只记录请求头名称，不记录请求头值、App Key 或 Access Token。该能力继续补齐 T1706 的通用真实 Adapter，但仍需按具体平台文档配置 URL、字段、请求头、签名和成功码并在线联调。

- [x] T1743 平台业务 API 支持 URL 路径和 Query 模板

补充验证记录：平台业务 API 操作模板的 `url` 现在支持在 path/query 中使用模板变量，例如 `https://open.vendor.test/api/orders/{{payload.orderId}}/delivery?shop={{shopName}}`。执行时会在发起外部 HTTP 前渲染 URL，并用渲染后的最终 URL 参与 GET query 拼接和 HMAC 签名；缺少 URL 模板变量会写 `business_api_url_template_missing_values`，渲染后不是合法 URL 会写 `business_api_url_template_invalid`，不会把错误 URL 请求到平台。协议、host、origin 不允许模板化，示例域名仍会在执行前被拦截，避免动态 host 绕过真实接口边界。该能力补齐按真实平台文档配置 `/orders/{id}`、`/refunds/{refundNo}` 等路径型 API 的通用执行能力，但 T1706 仍需逐平台填入真实模板并在线联调。

- [x] T1744 平台业务 API 支持幂等键模板和重复成功拦截

补充验证记录：平台业务 API 操作模板新增 `idempotencyKeyTemplate`，调用体也可显式传 `idempotencyKey`。后端会把幂等键转换成 SHA-256 hash 和尾号写入日志，不保存完整订单号或买家信息；同平台、同操作、同 `syncType` 已经存在相同幂等键的成功日志时，会在刷新 Token、签名和请求外部平台前拦截本次重复请求，写入 `requestCount=0`、`status=failed` 和 `platform_sync_logs.metadata.reason=business_api_idempotency_duplicate_success`，避免重复发货或重复退款请求被再次发送到真实平台。幂等键模板变量缺失或渲染结果非法会在请求前失败并写入 `business_api_idempotency_template_missing_values` 或 `business_api_idempotency_template_invalid`。该能力继续补齐 T1706 的真实平台 Adapter 安全边界，但 T1706 仍需逐平台按文档配置真实模板并在线联调。

- [x] T1745 平台状态页业务 API 支持真实联调参数

补充验证记录：后台平台状态页“调用业务 API”不再固定发送无业务字段的占位 payload。授权配置弹窗新增“联调 Payload”“联调 Metadata”和“幂等键”，点击调用时会把页面当前填写的 JSON 对象和幂等键传给 `POST /api/ops/platforms/:platform/business-api`；Payload 或 Metadata 不是 JSON 对象时前端直接拦截，不会请求真实平台。页面也提供“填入联调字段”按钮生成订单、买家、SKU、发货内容、物流号和退款号的空字段模板，运营必须替换成平台沙箱或真实测试订单参数后再联调。调用后弹窗会保留最近业务 API 联调结果，展示状态、HTTP、耗时、请求次数、失败原因、幂等尾号和日志 ID，便于复盘真实平台回执。该能力让 T1706 的通用 Adapter 可以从后台直接带真实订单/发货/退款参数做在线验收，但仍需逐平台真实凭据和文档配置才能关闭 T1706。

- [x] T1746 平台业务 API 显示操作级真实联调证据

补充验证记录：平台授权详情新增 `businessApiOperationEvidence`，后台授权弹窗会按默认业务 API 和每个 `businessApiOperations` 操作显示“已联调/待联调”。后端只把 `platform_sync_logs.status=success`、`requestCount>0`、`metadata.action=platform_business_api` 且 `operationCode`、`syncType` 都匹配的日志作为真实联调成功证据；保存授权配置的 `authorization_config`、失败日志、操作不匹配日志和幂等重复拦截产生的 `requestCount=0` 日志都不会点亮“已联调”。后台点击“调用业务 API”后会刷新授权详情证据，让运营能直接看到订单同步、发货回传、退款查询哪个接口真的跑通过，哪个还只是配置了模板。该能力减少 T1706 的验收误判，但 T1706 仍需逐平台真实凭据、真实 URL、字段、签名和成功码完成在线联调后才能关闭。

- [x] T1747 Apple 高风险动作显示逐类型生产证据
- [x] T1748 Apple 高风险动作合同检查覆盖 5 类动作
- [x] T1749 Apple 官网 Worker 运行异常不再卡住任务
- [x] T1750 平台业务 API 联调证据只认当前配置之后的成功日志
- [x] T1751 ID 自动化工作台直接展示 Apple 节点订阅当前设置
- [x] T1752 平台业务 API 幂等重复拦截明确标注未请求外部平台
- [x] T1753 Apple 官网 Worker 生产联调证据只认当前节点配置之后的成功任务
- [x] T1754 Apple 动作 Worker 生产证据只认当前执行器配置指纹
- [x] T1755 平台业务 API 联调证据只认当前操作配置指纹
- [x] T1756 Apple 余额 Worker 生产证据只认当前执行器配置指纹
- [x] T1757 Apple 官网 Worker 生产证据只认当前运行时配置指纹
- [x] T1758 Apple 官网 Worker 严格预检输出当前运行时配置指纹
- [x] T1759 真实能力矩阵展示平台业务 API 当前配置联调证据
- [x] T1760 新增全自动证据状态脚本并接入发布就绪检查
- [x] T1761 Apple ID 余额核对未配置 Worker 时转人工而非快照成功
- [x] T1762 Apple ID 余额人工成功回写必须带官网余额证据
- [x] T1763 Apple ID 独立状态检测接口必须带官网页面证据
- [x] T1764 Apple 节点订阅同步失败状态刷新后仍可见
- [x] T1765 禁止普通编辑把异常 Apple ID 直接恢复正常
- [x] T1854 收紧平台 Ping 和业务 API 成功提示，避免误认为全平台业务已接通
- [x] T1855 能力矩阵当前设置锚点显式滚动和高亮
- [x] T1856 平台业务 API smoke 和证据门强制检查必需操作覆盖

补充验证记录：后台平台状态页的 Ping 检查成功提示已改为“只证明本次 Ping/检查接口真实可访问”，批量检查也明确为“平台 Ping 检查完成”；业务 API 调用成功提示已改为“只代表当前平台、当前操作模板和本次回执字段通过”，不会把一个操作模板的一次成功回执误说成该平台订单、发货、退款接口全部联调完成。`npm run check:capability-boundaries` 已加入这些文案防回退检查，防止后续又把配置检查、Ping 成功或单次业务 API 成功包装成全平台已接通。

补充验证记录：真实能力矩阵 `/system/capabilities#current-settings` 现在会在页面挂载、激活和 hash 变化时主动滚动到“当前设置”区块，并短暂高亮当前区块；Apple 自动化、运维监控和平台状态页的“当前设置”按钮跳转后更容易直接看到线上读取到的 Worker、出口节点、平台证据和严格门禁状态。该改动只提升当前设置可见性，不改变任何自动化通过/失败判定。

补充验证记录：平台业务 API 生产等效 smoke 新增 `requiredOperations` / `PLATFORM_BUSINESS_API_SMOKE_REQUIRED_OPERATIONS`，默认示例要求 `order_sync`、`delivery_push`、`refund_query`。手写 `operations` 或 `discoverOperations=true` 自动发现的操作如果缺少必需操作，会在请求后台前失败，不会只跑通一个发货接口就误判整个平台 API 已联调。`automation:evidence-status` 的 `platform_business_api` 检查也默认要求这些必需操作已配置，并且每个当前配置指纹下都有 `requestCount>0`、`externalRequestSent=true`、2xx `httpStatus` 和 `responseSuccessEvidence` 的成功日志；若某个平台确实不需要某类操作，必须通过 `PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS` 显式调整门禁口径。该能力继续收紧 T1706，但 T1706 仍需真实平台凭据、真实 URL、字段、签名和成功码在线联调后才能关闭。

补充验证记录：平台业务 API smoke 进一步区分“单操作排查”和“T1706/full_auto 全覆盖验收”。输入文件或环境设置 `requireFullCoverage=true` / `PLATFORM_BUSINESS_API_SMOKE_REQUIRE_FULL_COVERAGE=true` 后，如果没有显式 required-operation override，脚本会默认要求 `order_sync`、`delivery_push`、`refund_query` 三类业务操作同时出现在本次 smoke 中，缺任一项会在请求后台前失败。普通单操作 smoke 仍可用于排查单个 URL、签名或回执映射，但输出会明确提示不能单独用于关闭 T1706 或宣称平台订单/发货/退款全链路已联调。

补充验证记录：平台业务 API smoke 又补了 required-operation override 防误用。`requireFullCoverage=true` 时，如果输入或环境显式把 `requiredOperations` 缩小到少于默认 `order_sync`、`delivery_push`、`refund_query`，脚本会在请求后台前失败；只有同时设置 `allowRequiredOperationOverride=true` / `PLATFORM_BUSINESS_API_SMOKE_ALLOW_REQUIRED_OPERATION_OVERRIDE=true` 才允许缩小覆盖范围。该例外只适合生产证据门禁也已经用同一 required-operation override 调整承诺范围的平台，避免把“自定义只验一个操作”包装成 full coverage。

补充验证记录：Apple 动作 Worker 运行时诊断新增 `productionVerificationByTaskType`，按 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 逐项显示是否已有真实 Apple 页面成功证据。后端只认 `resultPayload.source=apple_action_worker`、`workerStatus=success` 且 `applePageEvidence.actionType`、Apple 官方页面 URL、完成时间和页面摘要都合法的成功任务；只有 5 类动作都各自有证据时，`productionVerification.verified` 才会变为 true。真实能力矩阵同步显示“逐动作证据”，如果只跑通过充值，会显示 1/5 且待验收其他动作，不会把单个动作成功误判成 Apple 高风险动作 Worker 全部生产可用。该能力继续推进 T1702 的真实验收边界，但 T1702 仍需线上测试账号逐项执行并验收后才能关闭。

补充验证记录：Apple 高风险动作合同检查不再只发送单个 `check_renewal` 合成任务。`npm run apple-action:contract-check -- --strict` 会分别向 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 发送 `contractCheck=true` 合成任务，每个任务都必须启动成功、退出码为 0、stdout JSON 协议有效；strict 合成任务不能返回 `failed`，不登录 Apple 时应返回 `manual_required`。如果返回 `success`，`resultPayload.applePageEvidence.actionType` 必须等于当前任务类型，并带 Apple 官方页面 URL、有效时间戳和动作摘要。该门禁能发现只支持单个动作或动作类型回显错误的执行器，但仍只代表协议层通过，T1702 仍需线上测试账号逐项完成真实 Apple 页面动作验收。

补充验证记录：Apple 官网 Worker 锁定 `check_status` 任务后，执行计划缺失、Playwright 启动失败、出口检测异常、Apple 页面流程异常或其他非预期错误都会写入 `failed`，`errorCode=apple_web_worker_runtime_error`，并在 `resultPayload` 记录脱敏的 `source=apple_web_worker`、`workerStatus=failed`、`errorStage=worker_runtime` 和错误摘要。已提交的一次性验证码/人工输入如果进入本次尝试，会在异常路径里继续清除明文值。这样 Worker 异常不会只停留在服务端日志，也不会让任务长期卡在 `running` 或被误认为检测正常；T1705 仍需线上测试账号、出口节点和验证码接力真实验收。

补充验证记录：平台授权详情里的 `businessApiOperationEvidence` 现在只把当前授权/模板配置 `updatedAt` 之后的真实业务 API 成功日志作为“已联调”证据。旧配置时代的 `platform_business_api` 成功日志，即使 `operationCode` 和 `syncType` 匹配，也不会点亮当前操作；保存授权配置、更新 URL/签名/请求体/请求头/回执规则或刷新配置后，需要用当前配置重新调用业务 API 才会显示已联调。这样能避免平台模板改坏后页面继续拿旧成功记录冒充当前平台 API 可用。T1706 仍需逐平台真实凭据、真实 URL、字段、签名和成功码在线联调后才能关闭。

补充验证记录：ID 自动化工作台顶部的“状态查询”能力卡片现在会直接读取 Apple 节点订阅状态，展示当前脱敏订阅、同步状态、可用节点和国家分组；不需要打开“Apple 出口节点订阅”弹窗才能确认保存是否生效。保存订阅后如果同步节点失败，页面会明确提示“订阅已保存，但同步节点失败”，并保留脱敏订阅状态，避免把同步失败误解成配置没有保存。`check:capability-boundaries` 已补防回退检查，避免后续把工作台入口退回到只能在弹窗里确认当前设置。

补充验证记录：平台业务 API 幂等重复成功拦截现在会明确返回“未再次请求外部平台”，并在 `platform_sync_logs.metadata` 写入 `externalRequestSent=false`。后台平台状态页最近业务 API 联调结果新增“外部请求”字段；当原因是 `business_api_idempotency_duplicate_success` 时显示“未发送（幂等保护）”，避免操作员把重复幂等保护误判为平台接口故障，也避免为了重试而误触发重复发货或重复退款。防回退检查已覆盖后端提示、metadata 和前端结果面板。

补充验证记录：Apple 官网 Worker 运行时诊断的生产联调证据现在只查询当前 Apple 节点订阅保存/同步时间之后的 `apple_web_worker` 成功任务。保存新订阅、重新同步节点或更新节点配置后，旧节点/旧配置时代的 Apple 官网成功任务不会继续把当前 Worker 标成“生产联调已完成”；后台会提示需要在当前节点配置之后重新完成官网联调。该能力继续收紧 T1705 的证据边界，但 T1705 仍需线上测试账号、出口节点和验证码接力真实验收后才能关闭。

补充验证记录：Apple 动作 Worker 执行成功时会在任务 `resultPayload.workerConfigFingerprint` 写入当前 `APPLE_ACTION_WORKER_COMMAND`、`APPLE_ACTION_WORKER_ARGS` 和 `APPLE_ACTION_WORKER_TIMEOUT_MS` 的配置指纹；`GET /api/ops/apple-action-runtime` 只把同一指纹下的 `apple_action_worker` 成功任务计入 `productionVerificationByTaskType`。更换执行器命令、参数或超时后，旧执行器配置时代的充值、取消订阅、改手机号、改密保和续费检查成功记录不会继续点亮当前生产动作证据，需要重新用当前执行器逐项跑出 Apple 官网页面证据。该能力继续收紧 T1702 的证据边界，但 T1702 仍需线上测试账号逐项执行并验收后才能关闭。

补充验证记录：平台业务 API 调用成功或失败日志会写入 `metadata.operationConfigFingerprint`，该指纹来自当前操作模板、URL、请求体模板、请求头模板、回执映射、鉴权模式、签名模板以及已配置密钥/Token 的密文哈希。`businessApiOperationEvidence` 只把同一指纹下的 `platform_business_api` 成功日志显示为“已联调”；修改 URL、字段、签名、请求头、回执规则或更换凭证后，旧指纹成功日志不会继续点亮当前操作。后台证据列表会显示配置指纹尾号，便于核对当前模板是否重新跑通过。该能力继续收紧 T1706 的证据边界，但 T1706 仍需逐平台真实凭据、真实 URL、字段、签名和成功码在线联调后才能关闭。

补充验证记录：Apple 余额 Worker 执行成功时会在任务 `resultPayload.workerConfigFingerprint` 写入当前 `APPLE_BALANCE_WORKER_COMMAND`、`APPLE_BALANCE_WORKER_ARGS` 和 `APPLE_BALANCE_WORKER_TIMEOUT_MS` 的配置指纹；`GET /api/ops/apple-balance-runtime` 只把同一指纹下的 `apple_balance_worker` 成功任务计入生产余额证据。更换执行器命令、参数或超时后，旧执行器配置时代的余额成功记录不会继续点亮当前生产余额证据，需要重新用当前执行器跑出 Apple 官网余额页面证据。该能力继续收紧 Apple 官网实时余额的验收边界，但仍需线上测试账号完成真实余额页面登录联调。

补充验证记录：Apple 官网 Worker 成功或运行失败回写都会写入当前 `workerConfigFingerprint`，该指纹来自 `APPLE_WEB_CHECK_ADAPTER_VERSION`、headless、超时、会话目录、代理、sing-box、出口检测 URL 和兜底国家等会影响官网登录/检测的一次运行配置；`GET /api/ops/apple-web-runtime` 只把同一指纹下、且在当前 Apple 节点配置之后的 `apple_web_worker` 成功任务计入生产联调证据。更换 Worker 运行时配置后，旧运行时配置下的 Apple 官网成功任务不会继续点亮当前生产证据。该能力继续收紧 T1705 的证据边界，但 T1705 仍需线上测试账号、出口节点和验证码接力真实验收后才能关闭。

补充验证记录：`npm run apple-web:runtime-check` 现在会输出当前 Apple 官网 Worker 运行时配置指纹 `workerConfigFingerprint`，该指纹与 `GET /api/ops/apple-web-runtime` 使用同一套配置来源，包括 adapterVersion、headless、超时、会话目录、代理、sing-box、出口检测 URL 和兜底国家。生产联调前可先用 `-- --strict --apple-login-page` 验证出口和 Apple 登录页可达性，再核对脚本输出指纹是否与后台当前指纹一致；后续真实 `check_status` 成功任务也必须写入同一指纹才会点亮生产证据。该能力继续降低线上配置漂移风险，但 T1705 仍需真实测试账号完成官网登录、验证码接力和状态识别验收后才能关闭。

补充验证记录：真实能力矩阵的平台 Adapter 卡片现在会读取已配置平台的授权详情，汇总 `businessApiOperationEvidence` 中当前配置指纹下的业务操作模板数和真实成功日志数，显示“0/0 不能证明订单/发货/退款 API 已接通”“部分已联调”“模板已联调”或“部分读取失败”。这能直接暴露平台业务 API 仍缺哪些当前配置下的真实联调证据，避免只看平台授权配置数量就误判 T1706 已完成；T1706 仍需按真实平台凭据、URL、字段、签名和成功码逐平台在线验收后才能关闭。

补充验证记录：新增只读脚本 `npm run automation:evidence-status` / `npm run automation:evidence-status:strict`，用于从数据库证据核对 Apple 官网状态 Worker、Apple 高风险动作 Worker、Apple 余额 Worker、平台 OAuth refresh 和平台业务 API 操作模板是否已有当前配置指纹下的真实成功证据，并检查历史 `status=normal` Apple ID 是否能追溯到状态检测或 Apple 官网 Worker 的 Apple 官网页面证据。该脚本环境优先级为外部进程环境变量 > `.env.production` > `.env`，避免本地开发配置覆盖生产证据指纹；不会启动浏览器、不会登录 Apple、不会请求外部平台、不会写数据库，也不会打印明文密钥；数据库不可达会显示 unknown/error，不会伪造通过。普通 `npm run automation:evidence-status` 可作为半自动只读提醒；`npm run automation:evidence-status:strict`、`FIRST_RELEASE_MODE=full_auto` 或 `AUTOMATION_EVIDENCE_REQUIRE=true` 都会作为硬门禁，证据不完整时返回失败退出码。该能力继续防止 T1702/T1705/T1706 或历史 normal 数据被任务清单误勾成完成，但三项本身仍需真实线上联调证据才能关闭。

补充验证记录：Apple ID 余额核对的未配置 Worker 路径已从“系统快照成功”改成“系统快照参考 + 待人工/待配置 Worker”。批量创建余额核对任务时，如果缺少 `APPLE_BALANCE_WORKER_COMMAND`，后端会写 `status=waiting_manual_verify`、`manualRequired=true`、`errorCode=apple_balance_worker_required`、`resultPayload.workerStatus=blocked_by_missing_worker`，日志为 warning；手动执行同样不会写 `success`。API 结果只有任务真实 `success` 时才返回 `checkedBalance`，后台页面改为“ID 余额核对/创建核对任务”，缺 Worker 时不显示已核对余额差异。`check:capability-boundaries` 已补防回退检查。

补充验证记录：Apple ID `check_balance` 人工回写成功已补官网证据门禁。`POST /api/apple/automation-tasks/:id/result` 对余额任务写 `status=success` 时，必须提供非负 Decimal `resultPayload.balance` / `realTimeBalance` / `balanceSnapshot` 和 Apple 官方页面 `applePageEvidence`；缺余额、余额非法、页面 URL 不是 `apple.com`、缺检测时间或缺页面摘要都会拒绝，不会把人工备注或系统快照写成实时余额成功。后端会把余额标准化写入 `balance`、`balanceSnapshot`、`realTimeBalance`，并把带 query token 的 Apple URL 规范化到 origin + path。后台“回写成功”模板已对余额任务显示“需官网证据”并要求填写余额和页面证据；`check:capability-boundaries` 已补防回退检查。

- [x] T1795 Apple 余额/高风险动作缺 Worker 时创建阶段直接转人工

补充验证记录：通用 `POST /api/apple/automation-tasks` 创建 `check_balance` 时，如果未配置 `APPLE_BALANCE_WORKER_COMMAND`，后端会直接写 `status=waiting_manual_verify`、`manualRequired=true`、`errorCode=apple_balance_worker_required`、`resultPayload.workerStatus=blocked_by_missing_worker`，只保留系统余额快照参考，不再先写成 `queued`。创建 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 时，如果未配置 `APPLE_ACTION_WORKER_COMMAND`，后端同样直接写 `waiting_manual_verify` 和 `apple_action_worker_required`；只有对应 Worker 配置存在时才进入队列。后台自动化工作台已同步改名为“ID 余额核对/创建余额核对任务”，高风险动作区明确显示配置 Apple 动作 Worker 后才真实执行，未配置、失败或缺官网证据都会转人工。

补充验证记录：Apple ID 独立状态检测接口已补官网证据门禁。`POST /api/apple/accounts/:accountId/status-checks` 现在必须提交 `applePageEvidence`，并校验页面 URL 必须来自 `apple.com` 或其子域、检测时间必须是有效时间戳、页面摘要不能为空；否则不能创建状态检测记录，也不能更新账号状态为 `normal` 或其他检测结论。后台 Apple ID 列表的“状态检测”抽屉新增 Apple 官网页面 URL、检测时间、页面标题和页面证据摘要字段，默认 URL 指向 `https://account.apple.com/account/manage`。后端会把规范化后的 Apple 页面证据追加到备注和审计日志里，URL 会去掉 query/hash，避免 token 泄露。该能力堵住绕过自动化任务中心直接写账号状态的路径。

补充验证记录：Apple 节点订阅同步失败状态已从一次性弹窗升级为持久状态。`POST /api/ops/apple-web-gateways/sync` 同步失败时会在 `apple_web_gateway_subscription` 系统参数里写入 `lastSyncStatus=failed` 和脱敏失败摘要 `lastSyncError`；成功同步时写 `lastSyncStatus=success` 并清空错误。`GET /api/ops/apple-web-gateways` 会返回最近同步状态和错误，运维监控 Apple 节点页、ID 自动化工作台顶部状态查询卡都会固定展示当前脱敏订阅、保存时间、上次同步、可用/总节点和“上次同步失败”原因。这样保存了订阅但节点拉取失败时，刷新页面后也能看到当前设置和失败原因，不会误以为配置没有保存。

补充验证记录：Apple ID 普通编辑入口已禁止把异常账号直接改回 `normal`。`PATCH /api/apple/accounts/:id` 如果发现账号当前状态不是 `normal`，且请求尝试把 `status` 改为 `normal`，后端会拒绝并提示必须通过状态检测或 Apple 官网 Worker 写入 Apple 官网页面证据；普通编辑仍可把账号保守标记为需验证、锁定、密码错误、风险或未知。后台编辑抽屉在异常账号上会禁用“正常”选项，并提示恢复正常必须走状态检测或 Worker 证据回写，避免绕过 `applePageEvidence` 门禁。

补充验证记录：Apple ID 新建和批量导入入口已禁止把初始状态直接写成 `normal`。未填写状态时后端默认保存为 `unknown`；显式提交 `status=normal` 会被拒绝，必须先保存为未知，再通过状态检测接口或 Apple 官网 Worker 携带 `applePageEvidence` 写入正常。后台新建 Apple ID 表单默认选择“未知”，并禁用“正常”选项，防止随机录入的 ID 未经官网检测就进入正常库存。

补充验证记录：Apple ID 历史正常状态审计已补只读脚本。`npm run apple:normal-evidence-audit -- --strict` 会扫描当前数据库里 `status=normal` 的 Apple ID，只认可独立状态检测备注中的 `Apple官网证据` 或 `check_status` 自动化任务 `resultPayload.applePageEvidence` 里的 Apple 官方页面 URL、检测时间和页面摘要；找不到证据的账号会以脱敏 Apple ID 进入 `needsReviewSamples`，脚本不修改账号、不写任务、不写日志、不打印明文账号密码或数据库连接密钥。

补充验证记录：`npm run automation:full-ready` 已接入历史正常账号官网证据审计。全自动硬门禁现在会额外运行 `scripts/apple-normal-status-evidence-audit.mjs --env-file=.env.production --strict --sample-size=20`；只要生产库不可达，或存在 `status=normal` 但找不到状态检测/Apple 官网 Worker 页面证据的 Apple ID，就不能宣称 unattended Apple/platform automation 已生产可用。该检查仍是只读，不会自动降级账号状态，缺证据账号需要重新跑 Apple 官网状态检测或人工官网证据回写。

补充验证记录：`npm run automation:evidence-status` / `npm run automation:evidence-status:strict` 现在内置 `apple_normal_status_history` 检查项，会只读扫描当前数据库里的 `status=normal` Apple ID，并把缺少状态检测或 Apple 官网 Worker 页面证据的历史账号作为 warning/硬门禁失败原因输出。这样 `npm run release:review`、`npm run release:ready` 和 `npm run release:blockers` 不再只依赖 `automation:full-ready` 的额外审计才能发现历史假正常数据；普通报告模式可作为半自动 warning，`automation:evidence-status:strict`、`full_auto` 或 `AUTOMATION_EVIDENCE_REQUIRE=true` 会阻止通过。该检查仍不自动降级账号，处理动作必须是重新跑官网状态检测、人工官网证据回写，或保守改为 `unknown` / `need_verify` 等真实状态。

- [x] T1766 自动化任务结果回写禁止缺省成功

补充验证记录：`POST /api/apple/automation-tasks/:id/result` 现在必须显式传 `status=success|failed|need_review`。后端不再使用 `dto.status ?? 'success'`，缺少状态会直接拒绝并提示 `automation task result status is required`，不会因为调用方漏字段把 Apple 自动化任务写成成功；前端 API 类型和能力边界检查也同步把 `status` 收紧为必填。

- [x] T1767 礼品卡余额查询成功必须带 Apple 官网页面证据

补充验证记录：`APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND` 返回的礼品卡余额查询成功行现在必须同时包含非负余额和 `applePageEvidence`。后端会校验 Apple 官方页面 URL、查询时间和页面摘要；执行器返回 `success` 但缺官网页面证据或缺有效余额时，该行会写为 `failed`，不会再只凭脚本返回成功就显示礼品卡余额查询完成。内置 `scripts/apple-gift-card-balance-query.mjs` 已在成功解析余额时返回 Apple 页面 URL、标题、摘要和查询时间，API 响应也会带脱敏后的 `applePageEvidence` 供前端排查。

- [x] T1768 礼品卡余额失败批次不得显示已完成

补充验证记录：礼品卡余额查询批次状态已收紧为“全部行成功才 completed”。如果执行器失败、缺余额、缺 Apple 页面证据或任一行写为 `failed`，且没有待 OCR、待 Worker 或需人工项，批次会返回 `failed`；后台创建、执行和重试礼品卡查询时会弹失败提示并引导查看失败行，不会再把全失败批次显示为“礼品卡余额查询已完成”。

补充验证记录：历史礼品卡余额查询批次读取时也会重新校正状态。即使旧 `system_parameters.apple_gift_card_balance_check_runs` JSON 里曾把失败批次保存成 `completed`，后端读取时会根据行状态重新计算，含失败行的旧批次会返回 `failed`，不会继续在页面上显示已完成。

- [x] T1769 自动化证据状态脚本输出生产修复步骤

补充验证记录：`npm run automation:evidence-status` / `npm run automation:evidence-status:strict` 在数据库不可达、Apple 官网状态证据缺失、Apple 动作 Worker 未配置或缺少逐动作证据、Apple 余额 Worker 未配置或缺少官网余额证据、平台业务 API 操作缺少当前配置指纹成功日志时，会直接输出 `Next actions` 修复步骤。脚本会提示在能访问生产库的环境重跑、执行 Apple 官网 Worker 严格预检、补跑 Apple 状态/动作/余额真实测试账号任务，以及逐平台用真实订单/发货/退款参数完成业务 API 联调；`release:blockers` 汇总会保留这些修复步骤，避免只看到 `not passed` 却不知道下一步。`check:capability-boundaries` 已补防回退检查，防止自动化证据脚本或发布阻塞报告丢失这些修复步骤。普通报告模式下这些仍可作为半自动路线图提示；`automation:evidence-status:strict`、`full_auto` 或 `AUTOMATION_EVIDENCE_REQUIRE=true` 下则是硬门禁。

- [x] T1770 发布阻塞报告区分“无硬阻塞”和“证据未验证”

补充验证记录：`npm run release:blockers` 在半自动模式下如果生产数据库不可达，会直接列出 `Production database evidence` 阻塞项，不再只给出容易误解的 “No blocker detected” 或 warning 口径。报告会明确说明生产数据库证据不可读时，`maintenance_launch_checklist`、Telegram 检查清单、线上自动化证据和平台业务 API 日志都没有从生产数据验证；必须在能访问生产库的服务器或 CI 中重跑 `release:blockers`、`launch:gates:strict` 和 `automation:evidence-status:strict`。全自动证据 deferred 也不等于 full automation production-ready。`check:capability-boundaries` 已补防回退检查，防止发布报告把不可读证据包装成已确认通过。

- [x] T1771 发布就绪汇总标明半自动通过不等于全自动可用

补充验证记录：`npm run release:review` / `npm run release:ready` 的汇总阶段会检查 `Automation Evidence Status` 输出；如果自动化证据 `Overall: not passed`，即使半自动模式下该检查不是硬阻塞，最终 `Review summary` 也会打印 `Warnings`，明确 `release:ready` 不证明 Apple 状态/动作/余额、历史 normal Apple ID 或平台 full automation production-ready。若其他硬门禁通过但自动化证据仍未通过，strict 通过态也会写成 “Semi-auto release readiness gate passed with warnings”，并提示不能声称 full automation，直到 Apple、历史 normal Apple ID 和平台自动化证据通过。`check:capability-boundaries` 已补防回退检查，防止最终 strict gate 汇总阶段丢失这个警告。

- [x] T1772 上线手册同步半自动发布和全自动证据边界

补充验证记录：`docs/FIRST_RELEASE_HANDOFF.md`、`docs/PRODUCTION_ENV_RELEASE_GATE.md`、`docs/DEPLOYMENT.md` 和 `docs/ROADMAP_TO_LAUNCH.md` 已同步说明：`release:ready` 在 `semi_auto` 下带自动化证据 warning 时，只表示半自动首版发布门禁通过，不代表 Apple / 平台 full automation production-ready；要对外宣称全自动，必须在生产或生产等效环境运行 `npm run automation:full-ready` 并通过，底层证据门禁会执行 `npm run automation:evidence-status:strict`。`check:capability-boundaries` 已补文档防回退检查，防止上线手册重新把半自动通过写成全自动可用。

- [x] T1773 新增全自动生产可用硬门禁聚合入口

补充验证记录：新增 `npm run automation:full-ready`，用于在生产或生产等效环境验证“可以宣称全自动”的完整门禁。该脚本只读加载环境，优先级为外部进程环境变量 > `.env.production` > `.env`，避免本地开发 `.env` 覆盖生产全自动检查；脚本要求 `FIRST_RELEASE_MODE=full_auto`，串行执行生产 env 校验、Apple 官网 Worker 严格运行时预检、Apple 动作 Worker 合同检查、Apple 余额 Worker 合同检查和 `AUTOMATION_EVIDENCE_REQUIRE=true` 的自动化证据硬门禁；不会登录 Apple、不会请求平台业务 API、不会写数据库、不会发送通知、不会提交或推送代码。未通过时会明确提示不能宣称 unattended Apple/platform automation，避免把 `release:ready` 半自动通过或分散的证据脚本误读为全自动生产可用。

- [x] T1774 发布阻塞报告按生产配置优先读取证据环境

补充验证记录：`npm run release:blockers` 已从只加载本地 `.env` 调整为外部进程环境变量 > `.env.production` > `.env` 的优先级。这样 Telegram 检查清单、生产数据库证据和自动化证据详情不会被本地开发 `DATABASE_URL`、Worker 命令或发布模式误导；报告会打印加载来源和应用数量，但不会输出任何密钥值。底层 `automation:evidence-status:strict` 也会继承当前已合并的生产优先环境，继续在数据库不可达时明确提示不能证明 Apple / 平台全自动已真实可用。

- [x] T1775 上线手工门禁按生产配置优先读取数据库和发布模式

补充验证记录：`npm run launch:gates` / `npm run launch:gates:strict` 已从只加载本地 `.env` 调整为外部进程环境变量 > `.env.production` > `.env` 的优先级。这样 Telegram 真实测试状态、上线检查清单和 `FIRST_RELEASE_MODE` 判定不会被本地开发库误导；命令会打印环境来源加载数量，不打印密钥值。生产数据库不可达时仍会显示 runtime fallback 和未读取清单状态，不能把本地清单或本地 Telegram 测试当成生产门禁通过。

- [x] T1800 发布就绪门禁复用阻塞项聚合报告

补充验证记录：`npm run release:ready` 已新增 `Release Blockers` 聚合步骤，会执行 `npm run release:blockers` 并解析 `Blocking items`。只要 `release:blockers` 仍列出生产数据库证据不可达、Git 基线、生产环境或全自动证据等阻塞项，即使单个底层脚本本身退出码为 0，最终 `release:ready` 也会失败并提示不能继续发布。这样生产库不可读时不会只靠 runtime fallback、半自动 deferred 或分散检查误判为首版可发布；`check:capability-boundaries` 已补防回退检查。

- [x] T1848 严格上线验收总入口纳入发布就绪门禁

补充验证记录：`npm run acceptance:launch` 在设置 `REQUIRE_PROD_ENV=1` 或 `REQUIRE_MANUAL_GATES=1` 时，会先运行 `npm run release:ready`，再继续原有 `launch:gates:strict` 和 Git readiness。这样预发布或生产等效验收不会只验证本地业务闭环、生产 env 和手工门禁，还会读取 `release:blockers` 聚合出的生产数据库证据、Git 基线、自动化证据和全自动边界阻塞项；生产库不可达或仍有 Blocking items 时，strict acceptance 会失败。`check:capability-boundaries` 已补防回退检查。

- [x] T1776 上线状态总览按生产配置优先读取发布环境

补充验证记录：`npm run launch:status` 已从只加载本地 `.env` 调整为外部进程环境变量 > `.env.production` > `.env` 的优先级，并在报告顶部打印环境来源加载数量。这样 Phase 16/17 状态、`FIRST_RELEASE_MODE`、Telegram/上线清单数据库状态、生产 env 和 Git 状态都按同一生产优先环境解释；生产数据库不可达时继续显示 runtime fallback，不能把本地库里的检查清单当成生产上线证据。

- [x] T1777 上线检查清单写入脚本按生产配置优先连接数据库

补充验证记录：`npm run launch:checklist` 已从只加载本地 `.env` 调整为外部进程环境变量 > `.env.production` > `.env` 的优先级。这样记录 `prod_env`、`telegram_test`、`git_baseline` 手工证据时默认连接生产配置指向的数据库，不会把生产上线证据误写到本地开发库；`--list` 和 `--dry-run` 会打印环境来源加载数量，不打印密钥值。标记 `passed` 前仍会执行原有真实性校验：`prod_env` 必须通过生产 env 检查、`telegram_test` 必须有真实 Telegram 成功测试、`git_baseline` 必须有 Git 基线。

- [x] T1778 Apple sing-box 配置生成脚本按生产配置优先并收紧文件权限

补充验证记录：`npm run apple-web:sing-box-config` 已按外部进程环境变量 > `.env.production` > `.env` 的优先级读取数据库和 `FIELD_ENCRYPTION_KEY`，避免从本地开发库或本地加密密钥生成生产 sidecar 配置。生成脚本仍只从加密保存的 `apple_web_gateway_nodes` 读取节点，控制台只输出配置路径、节点数量和不支持数量，不打印节点密钥；写出的 sing-box 配置会显式设置并 chmod 为 `0600`，降低代理节点密钥泄露风险。生产库不可达或没有支持节点时脚本失败，不会生成伪配置。

- [x] T1779 Apple 动作/余额 Worker 合同检查按生产配置优先读取执行器环境

补充验证记录：`npm run apple-action:contract-check` 和 `npm run apple-balance:contract-check` 已按外部进程环境变量 > `.env.production` > `.env` 的优先级读取 Worker 命令、参数、超时和 strict 开关，并在 JSON 结果中输出环境来源加载统计但不打印密钥值。这样单独运行合同检查时，与 `npm run automation:full-ready` 聚合门禁看到的生产配置保持一致，避免本地 `APPLE_ACTION_WORKER_COMMAND` 或 `APPLE_BALANCE_WORKER_COMMAND` 冒充生产执行器。两个脚本也修正了参数解析失败时的错误收集顺序，`*_WORKER_ARGS` 非 JSON 字符串数组会稳定进入检查结果而不是异常中断。该能力仍只证明合成任务合同，不代表 Apple 官网真实登录、余额页面、充值、取消订阅、改手机号、改密保或续费检查已经生产联调完成。

- [x] T1780 发布模式读取遵守同一生产优先环境规则

补充验证记录：`npm run automation:full-ready`、`npm run automation:evidence-status`、`npm run release:blockers`、`npm run launch:gates`、`npm run launch:status` 和 `npm run launch:checklist` 的 `FIRST_RELEASE_MODE` 判定已统一使用加载后的有效 `process.env.FIRST_RELEASE_MODE`，只有未加载时才回退读取 `.env.production`。这样外部进程显式传入的发布模式会真正高于 `.env.production`，与脚本顶部声明的“外部进程环境变量 > `.env.production` > `.env`”一致；`launch:status` 也会在来源字段中识别 process env 覆盖。`check:capability-boundaries` 已补防回退检查，避免以后再把 `.env.production` 文件值错误地放到进程环境之前。

- [x] T1781 `full_auto` 生产环境校验前置拦截缺失 Apple Worker 配置

补充验证记录：`npm run prod:env:check` 和 API 生产运行时 `validateEnv` 已按 `FIRST_RELEASE_MODE=full_auto` 增加硬校验：必须显式设置 `APPLE_WEB_CHECK_WORKER_ENABLED=true` 或 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true`，必须配置 `APPLE_WEB_CHECK_PROXY_SERVER` 或 `APPLE_WEB_CHECK_SING_BOX_API_URL`，必须配置 `APPLE_WEB_CHECK_GATEWAY_REGIONS`、`APPLE_ACTION_WORKER_COMMAND` 和 `APPLE_BALANCE_WORKER_COMMAND`。脚本仍允许 Apple 代理或 sing-box sidecar 使用本机地址，因为生产容器内本机 sidecar 是合理部署形态；但公开域名和普通密钥仍不能使用 `example.com`、`localhost` 或 `127.0.0.1` 占位。`npm run automation:full-ready` 调用生产 env 校验时会设置 `VALIDATE_PRODUCTION_ENV_EFFECTIVE=true`，因此会按外部进程环境变量 > `.env.production` > `.env` 的有效环境拦截缺失 Worker 配置，而不是只看 `.env.production` 文件里的半自动模式。该校验只证明全自动前置配置存在，不能替代 `apple-web:runtime-check`、动作/余额合同检查、真实测试账号联调和 `automation:evidence-status:strict` 证据门禁。

- [x] T1782 自动化证据脚本按平台隔离匹配业务 API 成功日志

补充验证记录：`npm run automation:evidence-status` / `automation:evidence-status:strict` 的平台业务 API 证据匹配已显式校验 `platform_sync_logs.platform` 等于当前授权平台，并且查询成功日志时只读取当前已配置平台集合。这样不同平台即使使用相同 `syncType`、相同操作 code 或相同模板指纹，也不能互相点亮 `businessApiOperationEvidence`；每个平台必须在自己的当前配置指纹下产生 `requestCount>0` 的 `platform_business_api` 成功日志，才算该平台该操作真实联调通过。该收紧仍只处理证据归属，具体平台 URL、字段、签名、回执码和测试订单仍需逐平台在线验收后才能关闭 T1706。

补充验证记录：平台 OAuth Token 交换/刷新现在区分“请求前阻断”和“真实外部请求已发出”。示例 Token URL、缺少 App Key、缺少 Refresh Token、非法 redirectUri 或 clientIdParam 会写 `requestCount=0`、`metadata.externalRequestSent=false` 和具体 `reason`；只有真实发出 token endpoint 请求后成功或平台返回错误，才写 `requestCount=1`。平台业务 API 日志也改为只在 `metadata.externalRequestSent=true` 时默认计入请求数；业务 API 未配置、示例 URL、模板变量缺失、幂等重复、请求头/签名/URL 模板错误等请求前失败都会保持 `requestCount=0`，不会污染平台真实调用次数、错误率或“已联调”证据。该收紧不代表 T1706 已完成，T1706 仍需逐平台真实凭据、真实接口 URL、签名字段、回执码和测试订单在线联调后才能关闭。

- [x] T1783 Apple 官网状态自动化证据必须包含 Apple 官方页面 URL

补充验证记录：`npm run automation:evidence-status` / `automation:evidence-status:strict` 的 `apple_web_status` 证据匹配已从“存在 `applePageEvidence`”收紧为必须包含 Apple 官方域名的 `pageUrl` / `url`、有效检测时间和页面摘要，同时仍要求 `source=apple_web_worker`、`workerStatus=success`、当前 `workerConfigFingerprint` 和明确 `resultStatus`。这样即使旧任务写入了笼统 evidence 对象、非 Apple 页面 URL 或缺少页面摘要，也不会点亮“Apple 官网状态 Worker 已生产联调”的证据。该收紧直接对应 ID 状态检测不能再靠随便输入或非官网结果显示正常，仍需线上测试 Apple ID 通过 Apple 官方页面完成真实登录/验证/状态识别后才能关闭 T1705。

- [x] T1784 Apple 官网状态自动化证据只接受明确状态，不把 unknown 当生产成功

补充验证记录：`npm run automation:evidence-status` / `automation:evidence-status:strict` 的 `apple_web_status` 证据匹配已进一步收紧，只有 `normal`、`need_verify`、`locked`、`password_error`、`risk` 这 5 个明确官网识别结论可以点亮生产联调证据；`unknown` 即使出现在历史成功任务里，也不会被当作 Apple 官网状态 Worker 生产可用。这样可以避免“页面没识别清楚，但任务写了 unknown/成功”被误读成真实 ID 状态检测已完成。页面无法稳定分类时仍应转人工或失败，不应作为全自动可用证据。

- [x] T1785 独立 Apple 官网 Worker 容器持久化 Playwright 会话目录

补充验证记录：`docker-compose.apple-worker.yml` 已给 `apple-web-worker` 增加 `api_runtime:/app/.runtime` 挂载，让 `APPLE_WEB_CHECK_SESSION_DIR` 下的 Playwright 持久化会话、验证码接力和设备确认状态不会因为 Worker 容器重建而丢失。`docs/APPLE_ID_WEB_CHECK_WORKER.md` 和 `docs/DEPLOYMENT.md` 已同步说明独立 Worker 部署必须保留该挂载；`check:capability-boundaries` 已增加 `apple-web-worker-compose-persists-runtime-session` 防回退检查。该修复只保证 Worker 会话目录具备持久化部署条件，不替代 Apple 官网真实测试账号登录、验证码接力和生产证据门禁。

- [x] T1786 独立 Apple 官网 Worker overlay 禁止普通 API 同时消费官网检查任务

补充验证记录：`docker-compose.apple-worker.yml` 已在 overlay 中覆盖普通 `api` 服务为 `APPLE_WEB_CHECK_WORKER_ENABLED=false`、`APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP=false`，并设置 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true`，确保使用独立 `apple-web-worker` 容器时只有专用 Worker 消费 `check_status` 任务，普通 API 不会在缺少 sing-box/代理上下文时抢走任务并误转人工。overlay 同时给普通 API 注入 sing-box 地址，仅用于满足 `full_auto` 运行时配置完整性校验，不代表普通 API 会消费官网检查任务。后端生产运行时校验和 `npm run prod:env:check` 已同步允许 `full_auto` 使用“专用 Worker 已声明”的部署模式；没有本实例 Worker、也没有专用 Worker 声明时仍会失败。`check:capability-boundaries` 已补防回退检查；该修复只处理部署职责边界，不替代真实 Apple 官网登录联调和生产证据门禁。

- [x] T1787 独立 Apple 官网 Worker 容器关闭非目标后台轮询

补充验证记录：已扫描 API 自动启动后台任务，除 Apple 官网 `check_status` Worker 外，当前还有 Apple 官方价格轮询 Worker 可能随完整 Nest API 进程启动。`docker-compose.apple-worker.yml` 已在 `apple-web-worker` 服务中显式设置 `APPLE_OFFICIAL_PRICE_POLL_ENABLED=false`、`APPLE_OFFICIAL_PRICE_POLL_RUN_ON_STARTUP=false` 和 `APPLE_OFFICIAL_PRICE_POLL_BOOTSTRAP_PROVIDERS=false`，避免专用 Apple 官网 Worker 容器重复执行官方价格巡检；主 API 仍按 `.env.production` 自己的官方价格轮询配置运行。`check:capability-boundaries` 已补防回退检查。该修复只收窄独立 Worker 容器职责，不影响官方价格巡检本身的真实执行边界。

- [x] T1788 Apple 官网运行时预检识别专用 Worker 模式

补充验证记录：`npm run apple-web:runtime-check` 已新增 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED` 识别和 `currentProcessConsumesTasks` 输出。若当前进程设置 `APPLE_WEB_CHECK_WORKER_ENABLED=false` 且声明专用 Worker，严格预检会直接提示“当前进程不会消费 Apple 官网检查任务；专用 Worker 模式下请在 apple-web-worker 容器内运行本预检”，避免在普通 API 容器里跑出代理/Playwright 结果后误当作专用 Worker 已验收。`docs/DEPLOYMENT.md` 和 `docs/APPLE_ID_WEB_CHECK_WORKER.md` 已补专用 Worker 容器内执行命令；`check:capability-boundaries` 已增加防回退检查。该修复只保证预检目标进程正确，不替代真实 Apple 登录页、测试账号状态识别和生产证据门禁。

- [x] T1789 全自动聚合门禁在专用 Apple Worker 模式下进入 Worker 容器预检

补充验证记录：`npm run automation:full-ready` 已改为根据有效环境自动选择 Apple 官网运行时预检目标。若 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true` 且当前进程不是 `APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker`，聚合门禁会通过 `docker compose --env-file ${PROD_ENV_FILE:-.env.production} -f docker-compose.prod.yml -f docker-compose.apple-worker.yml exec -T apple-web-worker npm run apple-web:runtime-check -- --strict --apple-login-page` 进入专用 Worker 容器执行预检；只有真正的专用 Worker 进程才继续使用本地 `scripts/apple-web-worker-runtime-check.mjs --strict`。这样线上一键全自动验收不会把普通 API 进程或宿主机的 Playwright/代理检查误当成专用 Worker 已可消费任务。`check:capability-boundaries` 已覆盖脚本中的专用 Worker 路径和提示文案。该修复只保证门禁检查落在正确进程，不替代真实 Apple 官网登录、余额页面、动作执行、平台 API 联调和当前配置指纹下的生产成功证据。

- [x] T1790 Apple 官网专用 Worker 增加进程角色校验

补充验证记录：新增 `APPLE_WEB_CHECK_PROCESS_ROLE=api|dedicated_worker`。普通 API 和宿主机默认是 `api`，`docker-compose.apple-worker.yml` 会把普通 API 覆盖为 `api + APPLE_WEB_CHECK_WORKER_ENABLED=false`，把 `apple-web-worker` 覆盖为 `dedicated_worker + APPLE_WEB_CHECK_WORKER_ENABLED=true`。生产 `full_auto` 环境校验和 API 运行时校验会拦截“声明专用 Worker 但普通 API 仍消费任务”的组合；`npm run apple-web:runtime-check` 也会输出 `processRole`，并在专用模式下拒绝非 `dedicated_worker` 进程冒充专用 Worker 预检。该修复只消除部署角色歧义，不替代 Apple 官网真实账号联调和生产成功证据。

- [x] T1791 平台业务 API 生产证据必须来自真实外部请求

补充验证记录：平台业务 API 证据匹配已从 `success + requestCount>0 + operationConfigFingerprint` 进一步收紧为必须包含 `metadata.externalRequestSent=true` 和真实 `httpStatus`。真实 `fetch(requestUrl, ...)` 执行路径会在成功/失败回执日志中写入该标记；占位 URL、模板缺字段、签名模板错误、幂等重复拦截、未配置 Token 等发请求前失败路径不会写成外部请求证据。旧日志或手工写入的 success 即使平台、操作、syncType 和指纹匹配，也不能点亮 `businessApiOperationEvidence` 或 `automation:evidence-status:strict`。该修复只证明证据来自发出过 HTTP 请求的日志，仍需要按真实平台文档逐平台验收订单、发货、退款回执。

- [x] T1792 兑换码外部发货接入平台级真实限流门禁

补充验证记录：来源平台外部发货 Adapter 新增 `rateLimitMaxPerMinute`，后台配置页会展示并保存每分钟最大发货数，`0` 表示不限流。普通订单 `deliver-external` 和售后补发 `deliver-external` 都会在解密完整兑换码和发起 HTTP 之前，在数据库事务里用 PostgreSQL advisory lock 保护 `system_parameters` 中的 `code_delivery_rate_limit_{platformId}` 最近 60 秒预占用计数；达到限额时写入失败平台接口日志、`requestCount=0`、`requestBlockedBeforeHttp=true`、`externalRequestSent=false`、限流配置和最近预占数，并直接反馈限流错误，不会请求外部平台，也不会把订单或售后伪造成成功。成功预占会先写入限流状态再解密完整兑换码和请求外部平台，避免并发瞬间都在结果日志写入前越过限流。该能力是平台级硬门禁，不替代后续队列化延迟重试和逐平台字段映射。

- [x] T1799 平台配置检查 Ping 请求前阻断日志统计收紧

补充验证记录：`POST /api/ops/platforms/:platform/test-connection` 的日志请求数已改为只在 `metadata.externalRequestSent=true` 时默认计入真实请求。Telegram 仅配置检查、Ping URL 未配置、示例域名、缺少 Token/Secret、签名模板错误和自动刷新失败等请求前阻断路径都会写 `requestCount=0`、`externalRequestSent=false`，不会污染平台调用次数、错误率或“已联调”证据；只有真实发出平台 Ping HTTP 请求后，才写 `requestCount=1` 和 `externalRequestSent=true`。该收紧不代表 T1706 已完成，真实平台订单、发货、退款 API 仍需按各平台文档和当前配置指纹逐项联调。

- [x] T1850 全自动聚合门禁前置生产库诊断

补充验证记录：`npm run automation:full-ready` 已新增 `Production Database Diagnostics` 段，会在 Apple Worker、动作/余额合同和自动化证据门禁之前运行 `scripts/production-database-diagnostics.mjs`，只读区分生产库 DNS、TCP 和 Prisma `SELECT 1` 问题。生产库不可达时，全自动门禁会在失败摘要和修复顺序里明确先运行 `npm run prod:db:diagnose` 并修复数据库连通性，再继续 Apple 官网、动作/余额和平台业务 API 证据验收；该诊断不会写数据库、不会登录 Apple、不会请求平台业务 API，也不能替代 T1702/T1705/T1706 的真实生产证据。

- [x] T1851 内置 Apple 动作/余额 Worker 合同检查支持空 args 回退

补充验证记录：`npm run apple-action:contract-check -- --strict` 和 `npm run apple-balance:contract-check -- --strict` 在未显式配置 Worker command、使用内置默认 Worker 起点时，即使生产环境把 `APPLE_ACTION_WORKER_ARGS=[]` 或 `APPLE_BALANCE_WORKER_ARGS=[]` 留成空数组，也会回退到内置脚本参数 `scripts/apple-action-worker.mjs` / `scripts/apple-account-balance-worker.mjs`，避免只启动 `node` 进程导致合同检查误失败。若运营显式配置自定义 command，则仍按自定义 args 执行，不会偷偷套用内置脚本；这只修复合同检查入口，不代表 Apple 动作或余额已经完成真实官网联调。

- [x] T1852 Apple Worker 真实 smoke 按生产优先环境加载配置

补充验证记录：`npm run apple-workers:real-smoke -- --input /secure/apple-worker-smoke.json` 已改为按外部进程环境变量 > `.env.production` > `.env` 的优先级加载 Apple Worker、出口、会话目录和超时等运行配置，并只输出各 env 文件应用的 key 数量，不打印密钥值。这样在生产等效环境用测试 Apple ID 做余额/续费 smoke 时，不会因为未手动 export `.env.production` 而绕过 Apple 出口或会话设置；但该脚本仍不会写数据库，smoke 通过也不能替代正常任务执行后的 `automation:evidence-status:strict` 数据库证据门禁。

- [x] T1853 Apple Worker 真实 smoke 使用当前有效执行器

补充验证记录：`npm run apple-workers:real-smoke -- --input /secure/apple-worker-smoke.json` 不再硬编码只调用仓库内置 Worker。脚本会读取当前有效的 `APPLE_BALANCE_WORKER_COMMAND/ARGS` 和 `APPLE_ACTION_WORKER_COMMAND/ARGS`；未显式配置 command 时才回退到内置 `scripts/apple-account-balance-worker.mjs` 和 `scripts/apple-action-worker.mjs`。输出只展示 built-in/custom/disabled 和 args 数量，不打印命令参数值或密钥。这样生产或生产等效环境如果替换了真实 Apple 执行器，smoke 会测实际执行器，而不是误测内置起点；但 smoke 仍不写数据库，不能替代当前配置指纹下的正常任务成功证据和 `automation:evidence-status:strict`。

## Phase 18 - 数据、运维和安全增强

- [x] T1801 接入数据中心真实备份执行器
- [x] T1802 接入数据中心真实恢复执行器，并保留强确认保护
- [x] T1803 接入数据导入真实执行器和错误行报告下载
- [x] T1804 接入数据导出真实执行器、下载有效期和导出审计
- [x] T1805 增强异常登录识别、连续失败策略和通知
- [x] T1806 完成 MFA 真实绑定、恢复码和重置流程
- [x] T1807 建立生产日志保留、备份保留和磁盘告警策略
- [x] T1808 建立预发布环境上线演练记录
- [x] T1809 全自动聚合门禁失败摘要补修复动作
- [x] T1810 售后补发人工完成入口补显式确认硬门槛
- [x] T1811 兑换码订单人工确认发货补显式确认硬门槛
- [x] T1812 运维监控页展示全自动上线待办清单
- [x] T1813 全自动上线待办纳入发布模式硬门槛
- [x] T1814 全自动上线待办纳入最终严格门禁
- [x] T1815 运维监控摘要区区分最终门禁和证据严格验收
- [x] T1816 Apple 自动化任务操作提示按返回状态区分
- [x] T1817 平台检查结果提示按真实外部请求证据区分
- [x] T1818 官方价格采集提示按快照/变化/人工确认区分
- [x] T1819 Apple 动作任务创建提示按 Worker/人工状态区分
- [x] T1820 Apple ID 独立状态检测前端提示对齐官网证据门禁
- [x] T1821 真实能力矩阵展示当前生产自动化设置快照
- [x] T1822 真实能力矩阵接入全自动最终严格门禁运行结果
- [x] T1823 真实能力矩阵收紧 Apple 出口配置就绪判定
- [x] T1824 Apple 官网运行时诊断识别专用 Worker 部署模式
- [x] T1825 真实能力矩阵收紧动作/余额 Worker 已配置口径
- [x] T1826 Apple 官网运行时诊断拦截 dedicated_worker 未消费任务异常组合
- [x] T1827 Apple 官网运行时预检脚本同步拦截 dedicated_worker 未消费任务异常组合
- [x] T1828 平台业务 API 生产证据要求真实 2xx HTTP 成功状态
- [x] T1829 兑换码外部发货回执失败信号优先于成功码
- [x] T1830 平台业务 API 回执识别 status=fail 失败信号
- [x] T1831 平台业务 API 自定义回执路径失败信号优先于成功码
- [x] T1832 Apple ID 官网状态失败回写不得夹带状态改正常
- [x] T1833 续费任务和操作计划人工完成补显式确认硬门槛
- [x] T1834 兑换码 `deliveryMode=auto` 启用前直接拦截示例发货 URL
- [x] T1835 平台授权配置 UI 不再把已保存配置显示成已接通
- [x] T1836 运维监控执行器状态不再把已配置显示成可用
- [x] T1837 首页闭环状态不再把兑换码自动发货显示成可用
- [x] T1838 菜单模块说明不再把入口可用显示成真实执行可用
- [x] T1839 兑换码和平台配置操作提示不再把人工/配置动作显示成外部执行成功
- [x] T1840 平台状态后端消息不再把授权参数保存表述成接口已验证配置
- [x] T1841 设计和预发布演练文档不再默认宣称兑换码自动发货
- [x] T1842 后台品牌、首页提醒和上线清单不再默认宣称自动发货
- [x] T1843 兑换码失败通知和测试用例不再把人工/外部发货统称自动发货
- [x] T1844 平台配置检查文案不再混用测试连接或已接通口径
- [x] T1845 Apple ID 批量状态检测创建提示不再像已检测成功
- [x] T1846 数据中心人工状态更新不再像执行器运行或成功
- [x] T1847 Apple ID 批量余额核对创建提示不再像查询成功

说明：Phase 18 主要提升长期运行能力。生产上线前至少必须保证备份脚本、恢复演练、安全密钥、审计日志和基础监控可用。

补充验证记录：Apple 自动化工作台批量官网余额核对创建提示已从绿色成功改为按真实状态提示：配置了 Apple 余额 Worker 时仅提示任务已创建、等待 Worker 回写官网页面证据，完成前不代表余额查询成功；未配置 Worker 时提示已转人工、系统余额快照仅作参考。`check:capability-boundaries` 已增加防回退检查，禁止再用“结果表会自动刷新”这类容易被误读成余额已查成功的创建提示。

补充验证记录：数据中心页面的人工状态按钮已从“人工标记运行/失败”改为“人工改为运行中/失败”，页面说明明确“人工改状态只更新台账，真实成功只能由执行器写入”。手工修改备份、恢复、导入、导出、清理和重复合并任务状态后的提示也改为信息提示，说明未执行任务、成功仍只能由执行器写入。后端原有 success guard 保持不变，`check:capability-boundaries` 已增加前端文案防回退检查，避免人工台账状态再次被误读成真实执行。

补充验证记录：Apple ID 管理列表的状态列帮助和自动化工作台 ID 状态检测说明已进一步收口：状态只能由 Apple 官网 Worker 或带官网页面证据的人工检测确认，批量状态检测只是创建官网检测任务，缺出口或需验证时会转人工，完成前不代表状态正常。批量创建状态检测任务的前端提示已从绿色成功改为信息提示，`check:capability-boundaries` 已增加防回退检查，禁止再出现“勾选后直接检测/结果自动刷新”这类容易误读成已完成检测的口径。

补充验证记录：平台状态页、后端 Ping URL 未配置提示、API 文档和测试用例已统一把兼容入口 `test-connection` 表述为“配置检查”。保存授权后只提示“授权参数已保存”，真实 Ping 只证明 Ping 接口可访问，未配置 Ping URL 或业务 API Adapter 时只能保存授权参数/配置，不能证明订单、发货或退款 API 已接通；Telegram 仅启用通知配置时也明确配置检查不会发送 Telegram API。`check:capability-boundaries` 已补充防回退检查，禁止旧的“检查连接会真实请求 / 授权配置已保存即接通 / 测试连接伪装成功”口径回归。

补充验证记录：兑换码失败通知事件中文标题、seed 默认规则、通知单测、API 文档、路线图和 `docs/TEST_CASES.md` 已从“自动发货失败”改为“自动外部发货失败”；防重复发货测试步骤也从“点击自动发货”改为“外部发货或人工确认发货”。事件码仍保持 `code.delivery.failed` 兼容既有通知规则，但中文口径限定为外部 Adapter 自动尝试失败，避免把半自动人工确认流程说成自动执行。

补充验证记录：后台左上角品牌副标题已从 `ID · 自动发货` 改为 `ID · 半自动发货`；首页失败提醒从“自动发货失败”改为“发货失败”，并提示核对平台订单、兑换码锁定状态和外部回执；维护模块默认上线检查清单和 `npm run launch:checklist` 默认项已从“兑换码半自动发货端到端验收 / 验收发货”改为“兑换码半自动与外部发货验收”，要求人工确认、防重复，以及启用外部发货时必须验收真实 HTTP 成功回执和售后补发证据。`check:capability-boundaries` 已补充 UI、后端默认清单和脚本默认清单防回退检查。

补充验证记录：`docs/UI_DESIGN.md` 和 `docs/STAGING_DRILL.md` 已把兑换码区从默认“自动发货”口径收口为“半自动与外部发货”。设计文档现在要求兑换码默认按半自动发货设计，外部自动发货必须显示平台回执证据；预发布演练清单也把人工确认发货、外部 Adapter 真实 HTTP 成功回执、未配置时记录未验收、售后外部补发证据或人工确认记录分开验收。`check:capability-boundaries` 已增加文档层防回退检查。

补充验证记录：平台状态后端在“只保存授权、没有 Ping URL 或业务 API Adapter”时，返回消息已从“已保存授权配置”改为“已保存授权参数”，并继续明确不能证明真实平台订单、发货或退款 API 已接通。这样即使前端直接展示后端 `message`，也不会把授权保存误读成平台接口配置已经验收。`check:capability-boundaries` 已增加后端消息防回退检查。

补充验证记录：兑换码订单、售后补发、来源平台外部发货接口、功能开关示例和发货模板示例的操作提示已继续收口。手工确认发货成功提示改为“已人工确认发货并保存记录；未调用外部平台”；外部发货/补发成功提示改为基于“平台返回成功回执”；售后补发说明从“已配置的外部接口”改为“通过证据门禁的外部接口”；来源平台保存外部发货接口后提示“需真实 HTTP 2xx 成功回执后才算 auto 可用”；功能开关和发货模板示例不再写“兑换码自动发货”。`check:capability-boundaries` 已补充对应防回退检查，避免把人工确认、配置保存或示例文案误读成外部执行成功。

补充验证记录：后台模块配置里的高曝光菜单文案已收口：全局 `ready` 状态从“可用”改为“入口可用”；Apple ID 自动化入口改为“ID 自动化与人工工作台”，明确缺 Apple 官网/动作/余额 Worker 证据时只创建人工任务、不能写成功；兑换码业务设置和订单说明明确半自动发货、`auto` 需外部平台 Adapter 与 HTTP 2xx 成功回执；运维监控、平台状态和自动化日志说明改为 Worker 配置/证据状态和入队/转人工不等于成功。`check:capability-boundaries` 已增加防回退检查，避免菜单和模块卡片重新把入口存在误写成真实执行已接通。

补充验证记录：首页仪表盘“闭环状态”抽屉已把“兑换码自动发货：可用”拆成“兑换码发货：半自动可用”和“外部自动发货：需平台证据”，并把“高风险自动化”改为“高风险 Apple 自动化：待 Worker 证据”。这样首页不会把半自动发货或未验收的外部平台发货、Apple 动作 Worker 误展示成已全自动可用。`check:capability-boundaries` 已增加防回退检查，禁止首页重新出现“兑换码自动发货”旧文案。

补充验证记录：运维监控页 `Worker / 存储 / 磁盘` 的“动作执行器”和“余额执行器”卡片已从单纯显示“已配置/未配置”改为按生产证据状态展示“证据齐全 / 已配置待验收 / 配置异常 / 未配置”。只有当前执行器配置下有 Apple 官网页面成功证据时才显示证据齐全；仅配置 `APPLE_ACTION_WORKER_COMMAND` 或 `APPLE_BALANCE_WORKER_COMMAND` 但尚未通过合同检查和生产证据验收时显示“已配置待验收”。`check:capability-boundaries` 已增加防回退检查，避免把脚本配置误当作 Apple 官网动作或余额自动化已可用。

补充验证记录：平台接口状态页的授权配置弹窗已把“已保存授权配置”改成信息状态“已保存配置”，不再使用绿色成功标签；保存授权后也不再提示“业务 API 调用会真实请求外部平台”或“检查连接会真实请求 Ping URL”，而是提示业务 API 仍需真实 URL、测试参数和成功回执完成联调，Ping 也会按示例 URL、Token 和签名门禁判断是否接通。平台连接状态页顶部新增“当前设置”按钮，直接跳转到 `/system/capabilities` 的真实能力矩阵当前设置区，避免线上只进入平台页时找不到 Worker、出口节点、动作/余额执行器和平台业务 API 证据快照。`check:capability-boundaries` 已增加防回退检查，避免把保存配置误显示成平台订单、发货、退款 API 已接通。

补充验证记录：兑换码业务设置切换 `deliveryMode=auto` 时，后端现在会直接复用外部发货 Adapter 的 URL 拦截规则；当前 Adapter endpoint 无效，或仍是 `example.com`、`example.net`、`example.org` 及其子域名时，会在读取平台成功日志之前拒绝启用 `auto`，即使存在手工插入或旧配置遗留的 `code_delivery_external` 成功日志也不能放行。这样 `auto` 模式的启用条件同时要求“当前配置不是示例 URL”和“当前配置之后存在真实 HTTP 2xx 成功回执证据”。

补充验证记录：`POST /api/apple/renewal-tasks/:id/complete`、`PATCH /api/apple/renewal-tasks/:id` 从未完成状态改为 `completed`、以及 `POST /api/apple/action-plans/:id/complete` 已补充 `confirmManualCompletion=true` 后端硬门槛。缺少确认标志时后端拒绝写完成，不会只靠前端文案或弹窗约束；通过后审计日志会记录 `completionSource=manual_operator_confirmation`、`confirmManualCompletion=true` 和 `externalRequestSent=false`。这些入口仍只代表操作员已人工处理和核实，不代表系统自动登录 Apple 官网完成续费、取消订阅、充值、改资料或扣费验证。

补充验证记录：`POST /api/apple/automation-tasks/:id/result` 回写 `check_status` 时，只有任务结果状态为 `success` 或 `need_review` 才允许把 `resultStatus` 写入 Apple ID 状态和状态检测记录。`failed` 结果即使夹带 `resultStatus=normal`、Apple 官方页面 URL 和页面摘要，也只会保存失败任务结果，不会创建状态检测记录，也不会把 Apple ID 改成正常。这样 Worker 执行失败、超时或人工判定失败时，不能通过 payload 里的状态字段绕过真实成功/需验证边界。

补充验证记录：平台业务 API 自定义回执路径也已收紧失败优先规则。配置 `responseSuccessPath` / `responseCodePath` 后，如果嵌套字段例如 `result.status=fail` 且 `result.code=0`，后端会优先识别失败状态并写 `platform_sync_logs.status=failed`，不会因为成功码把平台拒绝回执伪装成业务 API 调用成功。`ops.service` 已增加嵌套 `result.status=fail + result.code=0` 回归测试。

补充验证记录：平台业务 API 标准回执判定已补充 `status/result=fail` 失败值。未配置自定义成功/失败字段时，如果平台回执同时带 `status=fail` 和 `code=0`，后端会按失败处理、写 `platform_sync_logs.status=failed`，不会把成功码覆盖明确失败信号。`ops.service` 已增加 `status=fail + code=0` 回归测试。

补充验证记录：兑换码外部发货共享 Adapter 已收紧平台回执判定：`success=false`、`ok=false` 或 `status` / `deliveryStatus` / `result` 为 `failed`、`failure`、`fail`、`error`、`rejected` 时，会优先判定为失败；即使同一回执里同时带 `code=0` 或 `code=200`，也不会把订单或售后补发写成已发货/已完成。订单外部发货测试已覆盖 `success=false + code=0` 的平台拒绝场景。

补充验证记录：平台业务 API 的生产联调证据进一步收紧：`businessApiOperationEvidence` 和 `automation:evidence-status` 现在不仅要求当前操作模板/鉴权/签名配置指纹匹配、`requestCount>0`、`externalRequestSent=true` 和 `platform_business_api` 成功日志，还要求日志里的 `httpStatus` 为 2xx。即使有人写入 `status=success` 但 `httpStatus=500` 的异常日志，也不会点亮“已联调”或全自动证据门禁。

补充验证记录：`npm run apple-web:runtime-check` / `npm run automation:full-ready` 已同步 API 诊断的 Worker 消费声明规则。预检结果现在会输出 `workerConsumerConfigured` 和 `workerConsumerConflict`；如果 `APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker` 但 `APPLE_WEB_CHECK_WORKER_ENABLED=false`，脚本会明确报错 `APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker requires APPLE_WEB_CHECK_WORKER_ENABLED=true`，全自动总门禁也会提示专用 `apple-web-worker` 进程必须开启消费后再重跑预检。

补充验证记录：`GET /api/ops/apple-web-runtime` 已进一步区分“API 进程声明由专用 Worker 消费”和“当前进程就是 dedicated_worker 但未开启 `APPLE_WEB_CHECK_WORKER_ENABLED=true`”两种情况。后一种现在会报错并显示 `APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker requires APPLE_WEB_CHECK_WORKER_ENABLED=true`，不会查询或复用历史 Apple 官网成功任务证据；真实能力矩阵的官网 Worker 卡片也会显示“配置异常”并标红，避免线上专用 Worker 实际未消费任务却被误判为可用。

补充验证记录：真实能力矩阵 `/system/capabilities` 的 Apple 动作执行器和 Apple 余额执行器卡片已收紧：仅配置 `APPLE_ACTION_WORKER_COMMAND` / `APPLE_BALANCE_WORKER_COMMAND` 且参数可解析时不再显示绿色，而是显示“已配置待验收”。动作执行器必须通过 `apple-action:contract-check -- --strict` 并补齐当前执行器配置指纹下 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 5 类真实 Apple 页面成功证据后才显示“证据齐全”；余额执行器必须通过 `apple-balance:contract-check -- --strict` 并取得当前配置指纹下的 Apple 官网余额成功证据后才显示绿色。参数解析失败会显示配置异常，未配置时继续提示转人工/系统快照，不会把脚本配置当成真实执行成功。

补充验证记录：`GET /api/ops/apple-web-runtime` 已补充 `dedicatedWorkerEnabled`、`processRole`、`currentProcessConsumesTasks` 和 `workerConsumerConfigured`，并按 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true` 识别专用 Apple Web Worker 模式。生产使用 `docker-compose.apple-worker.yml` 时，普通 API 进程会设置 `APPLE_WEB_CHECK_WORKER_ENABLED=false`、`APPLE_WEB_CHECK_PROCESS_ROLE=api`，由 `apple-web-worker` 容器消费任务；后台诊断现在会显示“专用 Worker 消费”，不再误报为 Worker 关闭。该修复只修正消费者声明和当前配置指纹证据查询，仍不会把专用 Worker 声明当成 Apple 官网登录联调成功；生产证据仍必须来自当前 Worker 配置指纹下带 Apple 官网页面证据的成功任务。

补充验证记录：真实能力矩阵 `/system/capabilities` 的 Apple 出口配置卡片已按 `FIRST_RELEASE_MODE=full_auto` 的环境硬门槛收紧：只有同时存在 `APPLE_WEB_CHECK_PROXY_SERVER` 或 `APPLE_WEB_CHECK_SING_BOX_API_URL` 这类可控出口配置，并声明 `APPLE_WEB_CHECK_GATEWAY_REGIONS`，才显示“满足门禁前置”。单独存在 sing-box 配置文件、Apple 节点记录或节点数量，不再让该卡片变绿；页面会明确提示缺少代理/sing-box API 或出口国家声明时不能当成生产出口已就绪。`check:capability-boundaries` 已增加防回退检查。

补充验证记录：真实能力矩阵 `/system/capabilities` 的“当前设置”区块已接入“运行严格门禁”按钮，调用既有只读接口 `POST /api/ops/automation/full-readiness/run` 固定执行仓库内 `scripts/full-automation-readiness.mjs`，并在同页展示退出码、耗时、完成时间和脱敏后的输出尾部。该入口不接收自定义命令，不写数据库，不触发 Apple 登录，不发送通知；运行失败会明确提示“全自动严格门禁未通过”，不能把当前设置展示或局部证据当作 unattended full automation 已经通过。

补充验证记录：真实能力矩阵 `/system/capabilities` 已新增“当前设置”区块，直接展示当前后端进程读取到的 `FIRST_RELEASE_MODE`、`APPLE_WEB_CHECK_WORKER_ENABLED`、Apple 出口配置、Apple 节点订阅、`APPLE_ACTION_WORKER_COMMAND`、`APPLE_BALANCE_WORKER_COMMAND`、平台业务 API 当前配置联调证据和当前配置生产证据状态。页面只展示已配置/未配置、脱敏订阅来源、可用节点数量、业务操作模板联调数量和配置指纹证据状态，不展示密钥、Token、原始代理或 Apple 账号信息；该区块用于解决线上写入配置后页面看不到当前设置的问题，并继续明确 semi_auto 不能宣称 unattended full automation、缺 Worker 时不会伪造状态检测或实时余额成功、平台业务 API 没有 `requestCount>0` / `externalRequestSent=true` / 真实 HTTP 成功回执时不能证明订单、发货、退款 API 已接通。`check:capability-boundaries` 已增加防回退检查。

补充验证记录：Apple ID 列表的“录入状态检测”抽屉说明和保存提示已改为明确基于 Apple 官网页面证据：非 Apple 官方 URL、缺检测时间或缺页面摘要会被拒绝；保存成功提示也改为“状态检测已保存，并已校验 Apple 官网证据”。前端原本已要求填写 Apple 官网页面 URL、页面摘要和检测时间，本轮补齐用户可见边界和 `check:capability-boundaries` 防回退检查，避免把独立状态检测误解成普通手工改状态。

补充验证记录：Apple 自动化工作台的充值、续费检查、取消订阅、改手机号、改密保等动作任务创建入口已改为按后端返回的任务状态提示：缺少 Apple 动作 Worker 或需要验证时提示已转人工；进入 `pending/queued/running` 时只提示等待真实 Worker，完成前不代表官网动作成功；不再把“任务创建”显示成“处理已开始”。同页官方价格巡检入口也改为提示批次已创建、等待执行结果，完成前不代表已采集成功。`check:capability-boundaries` 已增加防回退检查，禁止旧的“处理已开始/已开始回到表格/官方价格巡检已开始”文案回归。

补充验证记录：Apple ID 业务设置页的官方价格单来源采集已改为按返回结果提示：`manual_required` 提示转人工；有待确认变化时提示等待人工确认；有快照但无变化时提示已生成官方价格快照且未自动改业务价格；没有快照或变化时只提示没有新增结果。供应商批量采集也不再把“批次创建”显示成采集成功，改为提示等待执行结果，完成前不代表已采集成功。`check:capability-boundaries` 已增加防回退检查，禁止再使用旧的“官方价格已采集/官方价格采集批次已创建”成功兜底。

补充验证记录：平台连接状态页的单个平台检查和“检查全部”已改为按返回日志里的 `requestCount` 与 `metadata.externalRequestSent=true` 判断是否真的发出外部平台请求。单个平台如果只是内部组件检查、配置检查或未发送外部请求，会提示“不代表订单/发货/退款 API 已接通”；批量检查会汇总正常数、异常数和真实外部请求数，存在异常时不会再用成功提示收口。`check:capability-boundaries` 已增加防回退检查，禁止再把批量检查一律显示为“平台配置检查已完成”。

补充验证记录：Apple 自动化任务页的“执行/重试”操作已改为按后端返回的 `status` 和 `manualRequired` 展示提示：只有 `success` 才提示已完成并写入结果证据；`queued`/`running` 只提示等待真实 Worker 执行或回写，不代表官网动作成功；`waiting_manual_verify`/`need_review` 会提示人工验证或复核；`failed` 会提示任务执行失败且未写成功。`check:capability-boundaries` 已增加防回退检查，禁止再把任务入队、转人工或失败显示成“任务已执行/任务已重新入队”。

补充验证记录：`npm run automation:full-ready` 失败时会在末尾输出 `Failed sections and next actions`，逐项列出 Release Mode、Production Env Check、Apple Web Runtime Preflight、Apple Action Worker Contract、Apple Balance Worker Contract 和 Automation Evidence Gate 的下一步修复动作。该摘要不会把失败项降级或跳过；只帮助线上执行者明确配置 `full_auto`、补 Apple 出口/Worker、配置动作/余额执行器、进入生产库可读环境运行证据门禁等具体处理步骤，防止看到失败码后误以为半自动通过等于全自动可用。

补充验证记录：`POST /api/codes/after-sales/:id/complete` 已从空 body 可完成改为必须传 `confirmManualDelivery=true`，只作为线下已发出后的人工兜底。后端缺少确认标志时拒绝写 `completed`，审计日志记录 `completionSource=manual_operator_confirmation`、`confirmManualDelivery=true`、`externalRequestSent=false` 和可选人工说明；后台“人工确认完成”按钮会带上该确认标志。真实外部平台补发仍必须走 `deliver-external`，只有平台成功回执才算外部补发成功。

补充验证记录：`POST /api/codes/orders/:id/deliver` 已从只要发货内容即可确认改为必须传 `confirmManualDelivery=true`，只作为线下已发出后的人工确认入口。后端缺少确认标志时会在改订单、库存和发货日志之前拒绝，审计日志记录 `completionSource=manual_operator_confirmation`、`confirmManualDelivery=true`、`externalRequestSent=false` 和可选人工说明；后台“确认发货”弹窗明确提示不会调用外部平台，并带上确认标志。真实外部平台发货仍必须走 `deliver-external`，只有平台成功回执才会内部确认发货。

补充验证记录：运维监控的 `Worker / 存储 / 磁盘` 页签已新增“全自动上线待办”清单，直接基于 `apple-web-runtime`、`apple-action-runtime`、`apple-balance-runtime` 和平台授权详情的当前诊断状态生成待处理项。清单覆盖 Apple 官网 Worker/Playwright、Apple 出口节点/代理、官网状态生产证据、Apple 动作执行器、逐动作生产证据、Apple 余额执行器、余额生产证据、平台订单/发货/退款 API 证据，并显示下一步命令或配置动作；不会把“脚本已配置”“合同检查通过”“系统快照”或“没有平台业务 API 证据”显示成全自动已满足。

补充验证记录：`GET /api/ops/apple-web-runtime` 已返回当前 `FIRST_RELEASE_MODE` 并新增 `release_mode` 诊断项；后台“全自动上线待办”清单第一项会显示“发布模式 full_auto”。当当前模式仍是 `semi_auto` 时，页面会显示待处理，并提示只有在 Apple Worker、动作/余额 Worker、平台业务 API 和生产证据都可用后，才能运行 `npm run prod:env:set-mode -- --mode=full_auto`。这样 `automation:full-ready` 的首个硬门槛不会只停留在命令行，后台也不会漏掉发布模式导致误判全自动已就绪。

补充验证记录：后台“全自动上线待办”清单已新增“最终严格门禁”项，并接入 `POST /api/ops/automation/full-readiness/run`。该接口固定执行仓库内 `scripts/full-automation-readiness.mjs`，不接收用户传入命令，不写数据库，不发送通知，返回 `exitCode`、耗时和 stdout/stderr 尾部输出；页面可直接点击“运行严格门禁”查看失败项。即使发布模式、Apple 官网 Worker、Apple 出口、动作/余额 Worker、生产证据和平台业务 API 证据都显示满足，也仍会提示必须在生产或生产等效环境运行 `npm run automation:full-ready`；只有该命令整体通过后，才能宣称 unattended full automation。前置条件未满足时，该项会继续提示不能跳过严格门禁直接宣称全自动。

补充验证记录：运维监控顶部摘要已把 `automation:full-ready` 显示为“最终门禁”，并把 `automation:evidence-status:strict` 单独显示为“证据严格验收”。这样页面不会把证据查询脚本误展示成完整全自动发布门禁；最终能否宣称全自动仍以 `automation:full-ready` 整体通过为准。

补充验证记录：数据导出任务已接入真实 CSV 执行器，支持客户、来源平台、Apple ID 账号概览、Apple ID 订单、兑换码库存概览、兑换码订单等模块，单次最多 5000 行；导出文件默认保存到 `uploads/data-exports`，下载有效期默认 24 小时，下载接口返回文件流并写 `data.export.download` 审计日志。敏感原文字段不导出，只导出脱敏值或尾号。

补充验证记录：数据导入任务已接入真实 CSV 执行器，第一版支持 `customers` 和 `source_platforms` 两类低风险模块，文件从 `uploads/data-imports` 受控读取，单次最多 5000 行；部分成功会保留成功落库数据、失败行数量和 CSV 错误报告，错误报告默认写入 `uploads/data-import-errors`，下载接口返回文件流并写 `data.import.error_report.download` 审计日志。Apple ID 密码、完整兑换码、礼品卡完整码等敏感原文导入仍走专用业务模块，不通过数据中心通用导入器。

补充验证记录：数据中心备份任务已接入真实 PostgreSQL 备份执行器，`POST /api/data/backup-jobs/:id/execute` 会调用 `scripts/backup-postgres.sh`，成功后写入 `storagePath`、`fileSize` 和执行审计，失败时写 failed 状态并触发 `ops.backup.failed` 通知。数据中心恢复任务已接入强确认恢复演练执行器，`POST /api/data/restore-jobs/:id/execute` 要求确认文本 `CONFIRM_RESTORE_DRILL {restoreJobId前8位}`，并调用 `scripts/verify-postgres-restore.sh` 将备份恢复到临时库验证，不覆盖当前业务库；备份文件路径限制在 `DATA_BACKUP_DIR` 内。

补充验证记录：已为生产 Docker Compose 接入容器日志轮转，默认 `DOCKER_LOG_MAX_SIZE=20m`、`DOCKER_LOG_MAX_FILE=10`；`backup-postgres.sh` 已支持 `BACKUP_RETENTION_DAYS` 和 `BACKUP_RETENTION_COUNT`，默认保留 14 天且最多 30 份，并只清理当前数据库名匹配的 dump 文件；生产环境变量校验已覆盖这些保留策略参数。磁盘告警沿用运维监控健康快照，80% warning、90% critical，critical 时触发 `ops.disk.low` 通知事件。远程日志采集和异地备份属于生产运维部署增强，需在正式服务器上按实际存储方案配置。

补充验证记录：MFA 已完成个人绑定、TOTP 验证、恢复码一次性使用、管理员重置和登录链路拦截。MFA 密钥使用字段加密服务保存，恢复码只保存 hash；登录时已绑定 MFA 的账号必须提供动态验证码或恢复码，缺失或错误会写入 `login_logs` 的 blocked 记录并拒绝签发 JWT。安全中心策略设置页已接入“我的 MFA”绑定入口，登录页已支持输入动态验证码或恢复码。

补充验证记录：已建立 `docs/STAGING_DRILL.md` 作为预发布环境上线演练记录，包含预发布环境信息、演练前检查、必跑命令、业务验收记录、系统能力验收、问题记录和演练结论。本文件当前记录的是本地等效验收状态；真实预发布域名、服务器、Telegram 配置和上线策略确认后，需要按该记录补齐实际执行结果。

补充验证记录：来源平台快捷设置里的“兑换码业务发货模式”已进一步收口 `auto` 字典边界。保存或启用自动外部发货字典项时，页面只提示字典已保存/已开放选项，并明确业务切换 `auto` 仍需平台映射、真实 Adapter 和当前 HTTP 2xx 成功回执证据；状态字段说明也明确“启用 auto 不等于外部发货能力已验收”。`check:capability-boundaries` 已补充防回退检查，避免把字典启停误显示成外部平台发货已可用。

补充验证记录：Apple 自动化工作台的高风险动作入口继续收口。顶部说明已从“点开始后直接看结果表”改为点击后只创建任务，最终成功必须等真实 Worker 或人工官网证据回写；批量充值、取消订阅、资料维护按钮统一改为“创建任务”口径，导航卡片也明确取消订阅/资料维护只是创建任务并等待 Worker 证据或转人工。`check:capability-boundaries` 已补充防回退检查，禁止按钮重新写成“当前筛选全部充值/取消/维护”或“执行维护动作”这类容易误解为已直接操作 Apple 官网的文案。

补充验证记录：续费工作台里容易被误读为“系统自动续费”的文案已收口为“等待 Apple 扣费 / Apple 扣费核实”。前端视图、状态筛选和任务类型筛选不再显示“等待自动续费”，后端生成的续费计划标题也改为“等待 Apple 扣费”，余额不足说明改为“先充值后再等待 Apple 扣费”，风险任务改为“确认 Apple 扣费风险”。状态枚举值 `waiting_auto_renewal` / `wait_auto_renewal` 保持不变，只调整用户可见含义；`check:capability-boundaries` 已补充前后端防回退检查。

补充验证记录：Apple 自动化工作台的礼品卡余额查询主按钮已从“上传并开始查询”改为“上传并创建查询批次”。该入口只表示图片上传并建立查询批次，后续可能处于 OCR 待识别、缺执行器、需人工补录或失败状态；只有批次全部行成功且带 Apple 官网余额页面证据时才显示查询成功。`check:capability-boundaries` 已补充防回退检查，禁止重新把创建批次按钮写成直接开始/完成查询。

补充验证记录：Apple 自动化任务的通用执行入口继续收口。执行记录表和任务详情抽屉按钮已从“执行/执行任务”改为“尝试执行/尝试执行任务”，避免把点击按钮理解为必然完成 Apple 官网动作；Apple 动作 Worker 默认成功消息也从“执行器已完成”改为“返回成功并已通过官网证据校验”。后端仍会在 Worker 返回 `success` 但缺 `applePageEvidence` 时写失败，不会把缺官网证据的动作伪装成成功。`check:capability-boundaries` 已补充前后端防回退检查。

补充验证记录：Apple 自动化任务列表的 `success` 状态显示已从“成功”改为“证据成功”，批次统计从“成功 N”改为“证据成功 N”；礼品卡余额查询行状态从“成功”改为“官网证据成功”。数据库枚举值不变，只调整用户可见标签，避免绿色成功标签被误解成缺证据也已完成。`check:capability-boundaries` 已补充防回退检查，禁止自动化任务状态标签退回普通“成功”口径。

补充验证记录：Apple 官网验证码/人工输入接力提示已收口。后台提交验证码、设备确认或人工说明后，前端提示和后端任务日志都改为“重新入队等待 Worker 续跑；完成前不代表官网动作成功”，不再写“任务会重新执行”。`docs/APPLE_ID_WEB_CHECK_WORKER.md` 也已删除过期的“第一版还没有实现验证码接力流程”说明，改为明确验证码接力只延续同一 Apple 官网会话、不绕过 Apple 安全验证，人工输入默认 5 分钟过期且 Worker 消费后必须清除明文。`check:capability-boundaries` 已补充前端、后端和文档防回退检查。

补充验证记录：来源平台外部发货 Adapter 的保存提示已从绿色成功口径改为信息提示：“外部发货接口参数已保存；这不代表 auto 可用，仍需当前配置后的真实 HTTP 2xx 成功回执证据”。这样保存 URL、鉴权、重试和限流参数不会被误读成外部平台发货已经验收通过；`check:capability-boundaries` 已补充防回退检查，禁止重新用 `ElMessage.success` 展示外部发货接口配置保存。

补充验证记录：维护中心功能开关保存/启停提示已从绿色成功口径改为信息提示。保存只表示运行时配置已更新，不代表未接入业务代码的模块会自动生效；启用只表示该 key 的运行时配置开启，具体业务仍以已接入的路由守卫、按钮门禁或后端读取逻辑为准；停用只保证已接入入口会按配置拦截。`check:capability-boundaries` 已补充防回退检查，禁止功能开关配置保存/启停重新退回“已成功即已接入业务”的表达。

补充验证记录：平台连接状态页“检查全部”的批量提示继续收紧。批量检查现在只有在所有正常平台都产生 `requestCount>0` 且 `metadata.externalRequestSent=true` 的真实外部请求时，才使用绿色成功提示；如果只是部分平台发出了外部请求，会改用信息提示并明确“不能证明所有平台订单/发货/退款 API 已接通”。`check:capability-boundaries` 已补充防回退检查，避免局部外部请求被误读成全平台业务 API 已接通。

补充验证记录：Apple ID 账号列表和到期客户页的“充值”入口已收口为“手工充值入账”。这两个入口仍会真实创建 Apple ID 余额流水、更新系统余额和移动加权平均成本，但页面标题、按钮、弹窗说明、确认按钮和保存提示都会明确“未自动登录 Apple 官网兑换”。`check:capability-boundaries` 已补充防回退检查，禁止再把手工账务入账提示成普通“充值已保存”。

补充验证记录：兑换码业务的平台映射保存提示已改为信息提示：“平台映射已保存；它只用于订单识别和匹配，不代表外部发货 API 已接通”。平台映射是真实配置，但不能单独证明外部发货能力；`auto` 仍必须依赖来源平台真实 Adapter 和当前 HTTP 2xx 成功回执证据。`check:capability-boundaries` 已补充防回退检查，禁止平台映射保存重新退回绿色“已保存即已接通”的口径。

补充验证记录：Apple ID 账号页的余额“消费”入口已收口为“手工余额扣减”。该入口仍会真实生成系统余额扣减流水、按当前平均成本计算扣减成本并更新系统余额，但页面菜单、弹窗标题、说明、确认按钮、流水标签和保存提示都会明确“未自动登录 Apple 官网消费”。`check:capability-boundaries` 已补充防回退检查，禁止把系统账务扣减重新包装成普通“消费已保存”。

补充验证记录：续费任务相关提示继续收口。到期客户页提交续费/停止续费时只提示“工作台任务已创建”，并明确等待人工处理或 Apple 扣费核实，未自动登录 Apple 官网续费或取消订阅；续费任务详情页保存状态时只提示更新工作台记录，人工确认完成时明确“未自动登录 Apple 官网执行或验证扣费”。后端原有 `confirmManualCompletion=true` 硬门槛保持不变；`check:capability-boundaries` 已补充防回退检查，禁止回到“续费任务已提交/已保存/已人工确认完成”这种容易误解成官网动作已完成的绿色成功口径。

补充验证记录：兑换码售后补发的人工确认完成提示已改为信息提示：“售后单已人工确认完成并保存记录；未调用外部平台”。后端仍要求 `confirmManualDelivery=true` 并写入 `externalRequestSent=false`；真实外部补发继续只能走 `deliver-external` 且必须有平台成功回执。`check:capability-boundaries` 已补充防回退检查，禁止把售后人工兜底完成重新显示成外部平台补发成功。

补充验证记录：数据中心的备份、恢复演练、导入、导出、数据清理和重复合并“创建任务”提示已改为信息提示，明确创建任务只写待执行台账，不会立刻生成备份文件、恢复数据、写入业务数据、生成导出文件、删除数据或合并业务数据。真实成功仍只能由对应执行器写入；后端创建阶段的 `pending` 硬门槛保持不变。`check:capability-boundaries` 已补充防回退检查，禁止任务创建 toast 重新退回绿色“已创建”口径。

补充验证记录：兑换码订单的“生成发货内容”和 Apple ID 业务设置的“生成官方价格对比”继续收口为信息提示。生成发货内容只生成客户可见文本并保存查看记录，不调用外部平台，也不确认发货；手工官方价格对比只生成待确认变化，不自动同步业务价格。`check:capability-boundaries` 已补充防回退检查，禁止这两个生成类入口重新用绿色成功提示暗示外部动作或业务同步已完成。

补充验证记录：平台状态页的 OAuth 发起提示已从绿色成功改为信息提示。生成授权链接只代表已创建 state 并打开平台授权地址，还没有取得 Token，也不能证明订单、发货或退款 API 已接通；只有平台回调通过校验并真实换取 Token 后，才算授权完成。`check:capability-boundaries` 已补充防回退检查，禁止“生成 OAuth 链接”重新显示成授权成功口径。

补充验证记录：Apple 节点订阅同步提示已从绿色成功改为信息提示。订阅同步和节点解析是真动作，但只代表系统保存并解析出候选出口节点，不代表 Apple 官网 Worker 已可用，也不代表 ID 状态检测、余额核对或高风险动作已通过生产官网证据。ID 自动化工作台和运维监控都明确提示仍需 Apple Worker、出口门禁和生产官网成功证据；`check:capability-boundaries` 已补充防回退检查。

补充验证记录：通知中心 Telegram 配置保存提示已从绿色成功改为信息提示。保存 Bot Token、Chat ID 和通知级别只代表配置已加密托管，不证明 Telegram API 可达；只有点击测试发送且 Telegram API 返回成功后，页面才显示“Telegram 测试发送成功”。`check:capability-boundaries` 已补充防回退检查，禁止把配置保存重新显示成通道验收成功。

补充验证记录：安全中心“我的 MFA”绑定提示已从绿色成功改为信息提示。生成 TOTP 密钥和 otpauth URL 只代表进入绑定流程，不代表 MFA 已启用；必须输入验证码并通过 `enableMyMfa` 后才显示“MFA 已启用”。`check:capability-boundaries` 已补充防回退检查，避免把密钥生成误显示成账号 MFA 已生效。

补充验证记录：平台状态页“填入标准业务 API 模板”提示已从绿色成功改为信息提示。该按钮只把订单同步、发货回传、退款查询等标准模板草稿填入表单，尚未保存授权配置，也不会请求平台，更不能证明业务 API 已联调；真实联调仍必须保存真实 URL、字段、签名和成功码后调用业务 API，并取得当前配置指纹下的外部成功回执。`check:capability-boundaries` 已补充防回退检查。

补充验证记录：Apple ID 订单录入里的“新增客户资料”提示已从绿色成功改为信息提示。这里先把客户资料放进订单草稿，并不会立刻创建客户；只有提交订单成功后，后端才会按订单创建流程同步到客户管理。`check:capability-boundaries` 已补充防回退检查，禁止把草稿填入误显示成客户已创建或已同步。

补充验证记录：平台连接状态页的授权配置保存提示已从绿色成功改为信息提示。保存 App Key、Secret、Token、Ping URL 或业务 API 模板只代表授权参数已加密托管，不代表平台订单、发货或退款 API 已接通；真实接通仍必须通过 Ping、OAuth 刷新/回调或业务 API 调用产生真实外部请求和当前配置指纹下的成功回执。`check:capability-boundaries` 已补充防回退检查，禁止把授权参数保存重新显示成绿色成功口径。

补充验证记录：发货模板保存提示已从绿色成功改为信息提示，明确“只影响后续生成发货内容，不会自动发送给客户或平台”。删除确认也从“删除后自动发货和售后补发不能再选择”改为“删除后半自动发货内容生成、外部发货回执和售后补发不能再选择”，避免把模板配置误读成发货链路已自动执行。`check:capability-boundaries` 已补充防回退检查。

补充验证记录：余额对账页的“余额修正”入口已收口为“修正系统余额”。该入口仍会真实写入余额修正记录并更新系统余额、人民币总成本和移动平均成本，但不会自动登录 Apple 官网查询或验证余额，也不会生成官网实时余额证据；页面说明、字段帮助、确认按钮和保存提示都已明确这一点。`check:capability-boundaries` 已补充防回退检查，禁止重新用绿色“余额修正已保存”暗示官网余额也已验证。

补充验证记录：Apple ID 业务设置页的价格配置保存提示继续收口。保存 Apple 余额价全局规则只更新系统报价计算规则，不会同步 Apple 官网或触发官方价格采集；保存官方价格来源也只是保存采集配置，不会立即采集价格或同步业务价格。两个入口已从绿色成功改为信息提示，`check:capability-boundaries` 已补充防回退检查，禁止把内部报价规则或采集来源配置保存误显示成官方价格已采集/已同步。

补充验证记录：兑换码售后补发页的售后单创建和生成补发内容提示继续收口。创建售后单只建立待处理记录，不会生成补发内容或调用外部平台；生成补发内容只锁定新码并写 pending 发货日志，不代表已经外部补发或人工确认完成。两个入口已改为信息提示，真实外部补发仍只能走 `deliver-external` 并取得平台成功回执，人工兜底仍必须显式确认已线下发出。`check:capability-boundaries` 已补充防回退检查。

补充验证记录：通知中心的规则保存、规则启停和模板保存提示已从绿色成功改为信息提示。规则保存只更新后续事件触发配置，不会立即发送通知；启用只影响后续匹配事件，停用不会撤回已发送通知；模板保存只影响后续通知内容，不会立即发送消息。Telegram 测试发送仍保留绿色成功，因为它会真实调用 Telegram API。`check:capability-boundaries` 已补充防回退检查。

补充验证记录：Apple ID 业务设置页确认官方价格变化后的提示已改为“已同步到系统 Apple ID 业务设置；不会同步 Apple 官网”。该入口是真实更新本系统业务官网价、币种、周期和 Apple 余额价，不会调用 Apple 官网或外部平台；后端审核备注也同步改为“系统 Apple ID 业务设置”。`check:capability-boundaries` 已补充防回退检查，禁止重新把内部价格同步显示成普通“已同步到 Apple ID 业务设置”。

补充验证记录：上线检查清单页面和后端保存接口已收紧首版手工门禁。`telegram_test`、`prod_env`、`git_baseline` 不能再从后台页面或通用 `saveLaunchChecklist` 接口新标记为 `passed`，只能在真实 Telegram 测试、生产 env 校验或 Git 基线确认后，通过带真实性校验的 `npm run launch:checklist` 写入证据；已经由脚本验证为通过的历史状态仍允许页面保存其他备注字段。前端会禁用这些手工门禁的“通过”操作并提示使用真实校验脚本，后端缺少既有通过状态时会拒绝写入 `passed`。`check:capability-boundaries` 已补充前端、后端和单测防回退检查。

补充验证记录：Git 基线门禁继续收紧。`npm run launch:gates` 不再把 `npm run git:readiness` 运行时通过自动等同于 `git_baseline=passed`；Git readiness 只用于发现 remote 缺失、工作区未清理或密钥扫描失败等阻塞，最终放行仍必须由 `npm run launch:checklist -- --id=git_baseline --status=passed ...` 写入生产上线清单证据。`npm run launch:status` 和 `npm run release:blockers` 也会在 `git_baseline` 清单未 passed 时继续提示阻塞，避免“工作区干净”被误读成负责人已确认提交/推送策略。

补充验证记录：2026-06-30 21:04 PDT 安全中心敏感审批从“审批台账”接入真实敏感查看校验链路。Apple ID 敏感资料、客户完整手机号、Apple 礼品卡完整码、兑换码完整码查看请求现在支持 `approvalId`；只有审批单已批准、未过期、申请人、模块、字段、对象类型和对象 ID 全部匹配时，敏感访问日志才写 `approved=true`，未携带审批单的有权限查看会继续记录为 `approved=false`，不再伪装成已审批访问。Apple ID 充值流水不再返回完整礼品卡代码，只返回尾号遮罩；后台页面需要查看完整码时必须输入原因并走单独 reveal 接口。安全中心审批列表已显示审批单 ID，并明确批准不会自动展示敏感字段，查看时仍需携带审批单 ID 校验。`check:capability-boundaries` 已补充防回退检查，禁止敏感查看回到写死已审批或流水返回完整礼品卡代码。

补充验证记录：2026-06-30 21:09 PDT Apple 自动化工作台里的官方价格巡检确认入口已同步收口。确认弹窗和成功提示都明确只会同步本系统 Apple ID 业务设置里的官方价格和 Apple 余额价，不会同步 Apple 官网；该入口与 Apple ID 业务设置页确认官方价格变化保持同一真实边界。`check:capability-boundaries` 已补充防回退检查，禁止自动化工作台重新显示“已同步到业务设置”或把本系统价格同步误写成 Apple 官网同步。

补充验证记录：2026-06-30 21:15 PDT 兑换码业务设置保存提示继续收口。保存 `deliveryMode=auto` 成功时，页面明确提示“自动外部发货已通过当前证据门禁保存，后续订单仍只在平台明确成功回执后确认发货”；保存半自动或手工模式时分别提示需要人工确认或不会调用外部平台。后端原有 `deliveryMode=auto` 证据门禁保持不变：新建业务不能直接选 auto，编辑切换 auto 必须有平台映射、真实 Adapter 和当前 HTTP 2xx 成功回执证据。`check:capability-boundaries` 已补充防回退检查，禁止退回“兑换码业务已创建/已更新”这类容易误读成自动发货已经无条件可用的泛提示。

补充验证记录：2026-06-30 21:15 PDT 平台连接状态页单个平台检查和“检查全部”的成功提示继续收口。即使配置检查真实发出了外部请求并返回正常，前端也会提示“成功只证明该 Ping/检查接口可访问，订单/发货/退款 API 仍需业务 API 联调”；全量检查成功提示也改为“平台配置检查完成”，避免把 Ping 或配置检查误读成所有平台业务 API 已接通。`check:capability-boundaries` 已补充防回退检查，禁止回到“平台检查完成：正常 N，真实外部请求 N”的泛成功提示。

补充验证记录：2026-06-30 21:21 PDT Apple 自动化任务人工回写提示继续收口。人工回写成功结果时，官网状态、余额和高风险动作任务会提示“成功结果已回写，并已通过 Apple 官网证据校验”；人工回写失败结果会提示任务保持失败、未写成功；转人工和取消任务也分别提示未执行或确认官网动作成功、不会继续执行官网动作。后端原有证据门禁保持不变：`check_status`、`check_balance` 和 Apple 动作任务写 `success` 仍必须带 Apple 官方页面证据。`check:capability-boundaries` 已补充防回退检查，禁止退回“结果已回写/失败结果已回写/任务已转人工验证/任务已取消”这类泛成功提示。

补充验证记录：2026-06-30 21:28 PDT 维护中心的版本登记和系统参数保存提示继续收口。版本登记只更新发布台账，不会触发代码部署或回滚；系统参数保存只保存配置记录，只有明确读取该 key 的业务代码才会生效，不会让未接入读取逻辑的模块自动生效。`check:capability-boundaries` 已补充防回退检查，禁止退回“版本已登记/系统参数已保存”这类容易误读成部署或业务已生效的绿色成功口径。

补充验证记录：2026-06-30 21:32 PDT 续费任务工作台的延期和取消提示继续收口。延期只更新工作台提醒时间，不会自动登录 Apple 官网续费或验证扣费；取消只取消本系统续费待办记录，不会自动登录 Apple 官网取消订阅。取消确认弹窗也已明确这一点，`check:capability-boundaries` 已补充防回退检查，禁止退回“任务已延期1天/任务已取消”这类容易误读成 Apple 官网动作已执行的绿色成功口径。

补充验证记录：2026-06-30 21:38 PDT 续费任务批量生成提示继续收口。扫描开通记录后新增或更新的只是本系统续费工作台待办，不会自动登录 Apple 官网续费、取消订阅或验证扣费；`check:capability-boundaries` 已补充防回退检查，禁止回到只显示“扫描 N 条，新增 N 条，更新 N 条”的绿色成功口径。

补充验证记录：2026-06-30 21:38 PDT 来源平台快捷设置里的兑换码业务发货模式字典提示继续收口。非 auto 模式保存、启用或停用也只更新可选项，不会调用外部平台发货；auto 字典停用只隐藏可选项，不会取消历史发货记录。`check:capability-boundaries` 已补充防回退检查，禁止把字典维护重新显示成“兑换码业务发货模式已保存/已启用/已停用”的泛成功口径。

补充验证记录：2026-06-30 21:45 PDT Apple ID 详情页的续费和检测展示口径已同步收口。详情页不再显示“等自动续费”“续费成功”或“自动检测”这类容易误读成系统已自动完成 Apple 官网动作的标签，改为“等 Apple 扣费”“续费已核实”和“官网 Worker 检测”；状态检测空态也明确只有人工官网证据或真实 Worker 检测完成后才会显示结果。业务枚举值保持不变，只调整用户可见含义；`check:capability-boundaries` 已补充防回退检查。

补充验证记录：2026-06-30 21:51 PDT 数据中心的数据字典和系统参数保存提示继续收口。数据字典保存只更新可选项配置，只有读取对应分组和编码的业务代码才会生效；系统参数保存只写配置记录，只有明确读取该 Key 的业务代码才会生效，未接入读取逻辑的模块不会自动生效。`check:capability-boundaries` 已补充防回退检查，禁止退回“数据字典已保存/系统参数已保存”的泛成功口径。

补充验证记录：客户详情页和续费任务筛选项继续收口。客户详情页不再显示“等自动续费”，统一改为“等 Apple 扣费”；续费任务客户决定筛选不再显示“已续费成功”，统一改为“续费已核实”。枚举值 `waiting_auto_renewal` / `renewed_success` 保持不变，只调整用户可见含义；`check:capability-boundaries` 已补充防回退检查。

补充验证记录：客户详情页续费任务完成态继续对齐为“人工确认完成”。该状态只代表操作员已核实并处理本系统续费待办，不代表系统自动登录 Apple 官网完成续费、取消订阅或扣费验证；`check:capability-boundaries` 已补充防回退检查，禁止客户详情页续费任务完成态退回普通“已完成”。

补充验证记录：Apple ID 自动化工作台任务成功提示继续收口。任务返回 `success` 时页面不再显示普通“任务已完成”，改为“任务已通过证据门禁完成；请在详情查看结果证据”，强调成功必须来自后端官网页面证据或真实执行证据门禁；`check:capability-boundaries` 已补充防回退检查。

补充验证记录：Apple ID 自动化工作台人工回写成功提示继续收口。`check_status`、`check_balance` 和高风险 Apple 动作任务仍必须通过 Apple 官网证据校验后才显示绿色成功；其他任务人工回写 `success` 时改为信息提示“结果已回写为成功；请在详情核对来源证据，非 Apple 官网动作不代表官网执行”，避免裸“成功结果已回写”被误读成官网动作已经完成。`check:capability-boundaries` 已补充防回退检查。

补充验证记录：来源平台快捷设置里的旧“兑换码发货方式”字典提示继续收口。保存、启用或停用发货方式时只提示“只更新发货/补发可选项，不会调用外部平台或确认发货”，避免把字典选项维护误读成兑换码发货链路已执行或外部平台已接通；`check:capability-boundaries` 已补充防回退检查。

补充验证记录：维护中心“维护模式”保存提示继续收口。保存维护模式后页面明确提示当前作用于后台前端路由守卫，不等同于 Nginx/CDN/API 网关级拦截，避免把后台维护模式配置误读成生产入口全链路维护页已经生效；`check:capability-boundaries` 已补充防回退检查。

补充验证记录：Apple ID 业务设置里的业务套餐保存提示继续收口。保存业务只更新本系统业务套餐和下单配置，不会同步 Apple 官网，也不会触发官方价格采集；`check:capability-boundaries` 已补充防回退检查，禁止退回“Apple ID 业务已保存”的泛成功口径。

补充验证记录：来源平台快捷设置里的来源平台资料和 Apple ID 业务快捷编辑提示继续收口。保存来源平台只更新本系统来源和手续费配置，不代表平台授权、订单、发货或退款 API 已接通；在来源平台页快捷保存 Apple ID 业务也只更新本系统业务资料，不会同步 Apple 官网或触发官方价格采集。`check:capability-boundaries` 已补充防回退检查。

补充验证记录：自动化证据 strict 门禁继续收紧。`npm run automation:evidence-status:strict` 现在只读但会真正作为硬门禁：生产库不可达、Apple 官网状态/余额/动作证据缺失、历史 `normal` Apple ID 缺官网证据或平台业务 API 缺当前配置指纹下真实成功日志时，命令返回失败退出码，不再在 `semi_auto` 下以 0 退出误导为“strict 已通过”。`npm run release:ready` 仍使用普通自动化证据报告作为半自动 warning，避免把半自动首发强行等同于全自动；真正全自动承诺继续要求 `npm run automation:full-ready` 或 `npm run automation:evidence-status:strict` 通过。README 里的生产等效验收命令已统一为 `REQUIRE_PROD_ENV=1 REQUIRE_MANUAL_GATES=1 npm run acceptance:launch`，并通过 `check:capability-boundaries` 增加防回退检查。

补充验证记录：`npm run launch:status` 的 Recommended next steps 已收紧。手工门禁解决后不再提示直接运行普通 `npm run acceptance:launch` 和 `npm run git:readiness`，而是提示先跑 `npm run release:ready`，再跑 `REQUIRE_PROD_ENV=1 REQUIRE_MANUAL_GATES=1 npm run acceptance:launch`；Git 提交前检查改为建议 `npm run git:readiness:verbose`。这样上线状态速览不会把本地非 strict 验收误导成生产发布下一步，`check:capability-boundaries` 已补防回退检查。

补充验证记录：真实能力矩阵的“当前设置”区块已提升到页面首个内容区，并增加 `current-settings` 锚点；平台连接状态页的“当前设置”按钮会直接跳到 `/system/capabilities#current-settings`。页面运行状态加载也从全量 `Promise.all` 改为局部容错：Apple 官网运行时、动作执行器、余额执行器、出口节点或平台接口任一接口失败时，不再拖垮整页当前设置快照，已读取到的配置和证据仍会展示，失败项会在页面提示“部分运行状态加载失败”。`check:capability-boundaries` 已补防回退检查，避免线上再次出现设置已写入但当前设置区块不可见或一个接口失败导致全部状态看不到。

补充验证记录：真实能力矩阵和运维监控的“运行严格门禁”结果已改为本浏览器本地保留最近一次结果。点击后仍调用固定只读接口 `POST /api/ops/automation/full-readiness/run`，接口本身不接收自定义命令、不写数据库、不登录 Apple、不请求平台业务 API；前端只把已脱敏的 `FullAutomationReadinessRunResult` 写入 `localStorage`，刷新页面后可继续看到上次退出码、完成时间和输出尾部，方便复查失败项。该本地记录不算生产证据，也不能替代 `npm run automation:full-ready` 在生产或生产等效环境通过；`check:capability-boundaries` 已补防回退检查，避免把门禁历史结果改成数据库写入或远程副作用。

补充验证记录：严格门禁历史结果继续收口为“上次结果”而不是“当前通过”。真实能力矩阵和运维监控都会把本地保存的结果标成“上次严格门禁结果”；如果上次是通过但不是本次页面会话刚运行的结果，只显示橙色“上次通过”，并提示不能证明当前配置仍然通过、声明全自动前必须重新运行。运维监控的“最终严格门禁”待办也不再把本地历史 `ok=true` 当成当前 ready，只有本次页面会话刚运行并通过时才算满足，避免环境变量、Worker、出口节点或平台配置变化后继续拿旧结果冒充当前全自动可用。

补充验证记录：`npm run automation:full-ready` 失败输出已新增 `Operational repair order`，按生产 env、Apple 官网 Worker/出口节点、Apple 动作执行器、Apple 余额执行器、当前生产证据、历史 normal Apple ID、`full_auto` 切换顺序给出可执行修复步骤。该顺序明确要求在生产或生产等效环境处理，不允许用本地输出直接标记 `full_auto` ready；`docs/PRODUCTION_ENV_RELEASE_GATE.md` 已同步“全自动缺口修复顺序”，并通过 `check:capability-boundaries` 增加防回退检查，避免之后删除执行顺序或把 local-only 结果重新误读为全自动生产可用。

补充验证记录：新增内置 Apple 账号余额 Worker 起点 `scripts/apple-account-balance-worker.mjs`。该脚本按 `APPLE_BALANCE_WORKER_COMMAND=node`、`APPLE_BALANCE_WORKER_ARGS=["scripts/apple-account-balance-worker.mjs"]` 接入时，会用 Playwright 打开 Apple 官方登录页和余额页，使用持久化会话、可选代理、可选余额选择器读取页面；只有解析到非负余额并生成脱敏 `applePageEvidence` 时才返回 `success`。合同检查或合成任务只返回 `manual_required`，不会登录 Apple；验证码、设备确认、CAPTCHA、页面结构变化或无法解析余额时也返回 `manual_required`，不会把未知页面伪造成官网实时余额成功。`.env.example`、`.env.production.example` 和 `docs/APPLE_ID_WEB_CHECK_WORKER.md` 已默认指向该内置起点，但生产必须用真实测试账号跑出当前配置指纹下的官网余额成功证据后才能点亮全自动证据。

补充验证记录：新增内置 Apple 动作 Worker 保守起点 `scripts/apple-action-worker.mjs`。该脚本按 `APPLE_ACTION_WORKER_COMMAND=node`、`APPLE_ACTION_WORKER_ARGS=["scripts/apple-action-worker.mjs"]` 接入时，合同检查会覆盖 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 五类任务并全部返回 `manual_required`，不会用合成账号登录 Apple；生产运行时默认不会点击充值、取消订阅、改手机号或改密保这类破坏性/改资料动作，只会转人工。`check_renewal` 可登录 Apple 官网并访问 `APPLE_ACTION_WORKER_CHECK_RENEWAL_URL`，但只有命中 `APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR` 或任务输入中的期望文本时才返回带 `applePageEvidence` 的 `success`；否则保留脱敏页面证据并转人工。`.env.example`、`.env.production.example`、`docs/APPLE_ID_WEB_CHECK_WORKER.md` 和 `check:capability-boundaries` 已同步，避免把内置脚本误读成 5/5 高风险动作自动化已经生产完成。

补充验证记录：新增 `npm run apple-workers:built-in-contract-check` 聚合命令，固定把 `APPLE_ACTION_WORKER_COMMAND` / `APPLE_BALANCE_WORKER_COMMAND` 指向仓库内置的 `scripts/apple-action-worker.mjs` 和 `scripts/apple-account-balance-worker.mjs`，并分别运行 strict 合同检查。该命令只发送合成任务，不登录 Apple、不写数据库、不请求平台 API、不发送通知；通过只说明内置 Worker 起点仍符合 stdin/stdout 协议并保持保守 `manual_required` 边界，不代表 Apple 登录、余额查询、充值、取消订阅、改手机号、改密保、续费检查或平台自动化已生产可用。`docs/APPLE_ID_WEB_CHECK_WORKER.md` 和 `check:capability-boundaries` 已同步，避免把内置协议检查误读成 `automation:full-ready`。

补充验证记录：新增 `npm run apple-workers:real-smoke -- --input /secure/apple-worker-smoke.json`，用于在生产等效环境用显式提供的测试 Apple ID 真实调用内置余额 Worker 和 `check_renewal` Worker。该脚本要求输入 JSON 提供 `appleAccount.appleId` 和 `appleAccount.password`，输出会脱敏 Apple ID、密码和验证码；它不会写数据库、不会请求平台 API、不会发送通知、不会提交代码，但内置 Worker 可能在 `.runtime` 下写入 Playwright 登录会话。默认只有所选检查返回 `success` 才通过；验证码、设备确认、页面未识别或续费验收文本未命中都会返回失败码和 `manual_required`，不能作为生产成功证据。`--allow-manual-required` 只用于验证人工验证分支可达，不允许代替 `automation:evidence-status:strict` 或 `automation:full-ready`。

补充验证记录：真实能力矩阵首屏继续补强“当前设置结论”。页面现在会直接显示“你填的节点订阅”的脱敏 URL、保存时间、可用节点数、同步状态和使用边界，并明确有订阅或节点只代表 Apple 出口候选存在，不能当作 Apple 官网 Worker 可用；还必须取得当前 Worker 指纹下的 Apple 官网页面成功证据。首屏同时显示当前最优先卡点和下一步命令，避免线上配置已经保存但用户不知道应该去同步节点、跑 runtime check、跑 action/balance 合同检查、联调平台业务 API，还是运行最终 `automation:full-ready`。运维监控 Apple 节点页也增加“使用边界”，`check:capability-boundaries` 已补充防回退检查。

补充验证记录：`.env.example` 和 `.env.production.example` 已把 Apple 动作 Worker、Apple 余额 Worker 默认指向仓库内置保守起点：`APPLE_ACTION_WORKER_COMMAND=node`、`APPLE_ACTION_WORKER_ARGS=["scripts/apple-action-worker.mjs"]`、`APPLE_BALANCE_WORKER_COMMAND=node`、`APPLE_BALANCE_WORKER_ARGS=["scripts/apple-account-balance-worker.mjs"]`。这样部署后后台会显示执行器命令已配置，不再因为示例 env 留空而卡在“未配置”。该默认只表示 Worker 命令入口存在；内置动作 Worker 仍不会自动点击充值、取消订阅、改手机号或改密保，余额 Worker 仍必须用真实测试账号跑出 Apple 官网页面证据。`automation:evidence-status:strict` 和 `automation:full-ready` 仍会在缺当前配置指纹下真实成功证据时失败，不能把默认配置误读成生产全自动已完成。

补充验证记录：2026-07-01 00:34 PDT Apple 动作 Worker、Apple 余额 Worker 的默认开启已从 `.env.example` / `.env.production.example` 推进到后端运行时、运维诊断、生产 env 校验和合同检查脚本。现在缺少 `APPLE_ACTION_WORKER_COMMAND` 或 `APPLE_BALANCE_WORKER_COMMAND` 时，API 和合同检查会自动使用内置 `node scripts/apple-action-worker.mjs`、`node scripts/apple-account-balance-worker.mjs` 起点；只有显式设置 `APPLE_ACTION_WORKER_DISABLED=true` 或 `APPLE_BALANCE_WORKER_DISABLED=true` 才会关闭默认入口并转人工/系统快照边界。`FIRST_RELEASE_MODE=full_auto` 生产校验不再要求显式 command，但会拦截 disabled=true；这仍只证明执行器入口默认存在，不代表 Apple 官网状态、余额、充值、取消订阅、手机号、密保或续费检查已经生产联调成功，真实可用仍必须通过当前配置指纹下的 Apple 官网页面证据和 `automation:full-ready`。

补充验证记录：2026-07-01 00:51 PDT `npm run release:blockers` 和 `npm run launch:gates` 的 Git 基线提示已收口为三层边界：`npm run git:readiness` 安全扫描失败、扫描通过但工作区仍有待审查改动、以及生产上线清单 `git_baseline` 未记录。现在工作区有改动时仍会阻塞首版 Git 基线，但状态会显示“Git readiness scan passed, but working tree has uncommitted or untracked files pending review”，不会把待审查/待授权提交误报成 Git readiness 安全扫描失败。

补充验证记录：2026-07-01 00:54 PDT 新增只读生产数据库诊断命令 `npm run prod:db:diagnose`。该脚本按外部进程环境变量 > `.env.production` > `.env` 加载配置，只输出脱敏后的数据库目标、DNS 解析结果、TCP 连接结果和 Prisma `SELECT 1` 结果，不打印数据库用户名、密码或完整连接串。`npm run release:blockers` 的生产数据库证据阻塞项已指向该命令，方便区分 DNS/网络不可达、TCP 不通和数据库凭据/SSL/权限问题；该诊断仍不写数据库，也不能替代 `npm run automation:evidence-status:strict` 的 Apple/平台真实证据门禁。

补充验证记录：2026-07-01 PDT `npm run apple-workers:real-smoke -- --input /secure/apple-worker-smoke.json` 的成功判定继续收紧。真实 smoke 现在不再只看执行器 stdout 里的 `status=success`；余额检查返回成功时必须带非负 Decimal 余额和 Apple 官方页面 `applePageEvidence`，`check_renewal` 返回成功时必须带 Apple 官方页面 `applePageEvidence` 且动作类型匹配 `check_renewal`。缺官网页面 URL、有效时间、页面摘要、余额或动作类型时，脚本会把该次 smoke 标为失败并保留 `originalStatus=success`，防止自定义 Worker 用空 success 冒充真实 Apple 官网联调。`--allow-manual-required` 仍只允许人工验证分支可达，不会放过证据不合格的 success；该 smoke 仍不写数据库，不能替代正常任务执行后的 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT 平台业务 API 生产联调证据继续收紧。真实业务 API 成功日志现在会写入脱敏 `metadata.responseSuccessEvidence`，记录本次成功来自配置回执字段、配置 code 字段或标准成功字段，以及对应字段和值；日志仍不保存完整平台响应正文、请求 payload、请求头值或明文 Token。`businessApiOperationEvidence` 和 `automation:evidence-status` 现在只认当前配置指纹下同时满足 `requestCount>0`、`externalRequestSent=true`、2xx `httpStatus` 和 `responseSuccessEvidence` 的 `platform_business_api` 成功日志。旧的 2xx success 日志、手工写入 success 或缺回执成功摘要的日志即使指纹匹配，也不会继续点亮“已联调”或 full automation 证据；T1706 仍需按真实平台凭据、URL、字段、签名和成功码逐平台在线联调后才能关闭。

补充验证记录：2026-07-01 PDT “当前设置”入口继续补强。除平台接口状态页外，Apple ID 自动化工作台和运维监控顶部也新增“当前设置”按钮，统一跳转到 `/system/capabilities#current-settings`，直接展示 `FIRST_RELEASE_MODE`、Apple 官网 Worker、专用 Worker、出口节点、动作/余额执行器、平台业务 API 证据和严格门禁结果。这样线上配置写入后，不需要猜是去平台页、运维页还是自动化页查；所有高频入口都能回到同一个当前生产设置快照。`check:capability-boundaries` 已补充防回退检查。

补充验证记录：2026-07-01 PDT Apple Worker 真实 smoke 执行路径继续补强。新增不含真实账号的 `scripts/fixtures/apple-worker-smoke.example.json` 模板，线上可复制到 `/secure/apple-worker-smoke.json` 后填入一次性测试 Apple ID，再运行 `npm run apple-workers:real-smoke -- --input /secure/apple-worker-smoke.json`。`npm run automation:full-ready` 的 `Operational repair order` 也新增 “Apple real smoke rehearsal” 步骤，提醒先用真实测试账号验证当前 Worker、出口、会话和页面证据，再创建正常任务写入生产库证据；该 smoke 仍不会写数据库，不能替代 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT 平台业务 API 真实 smoke 执行路径继续补强。新增 `npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json` 和不含真实密钥的 `scripts/fixtures/platform-business-api-smoke.example.json` 模板；线上填入后台 API 地址、管理员 Bearer Token、平台、操作、幂等键和安全测试订单 payload 后，脚本会通过后台接口真实调用已配置的外部平台业务 API。该 smoke 会写 `platform_sync_logs` / `audit_logs`，可能刷新平台 Token，但不会提交代码、部署、发送 Telegram 或修改 Apple 账号；只有 `requestCount>0`、`externalRequestSent=true`、2xx `httpStatus`、`operationConfigFingerprint` 和 `responseSuccessEvidence` 同时满足才通过，幂等重复、示例 URL、模板缺字段、签名错误、平台失败回执或缺成功证据都会失败。`npm run automation:full-ready` 的 `Operational repair order` 已新增 “Platform business API real smoke rehearsal” 步骤，提醒逐平台、逐操作跑真实 smoke 后再用 `automation:evidence-status:strict` 从生产库确认 full automation 证据。

补充验证记录：2026-07-01 PDT Apple 官网状态检测真实 smoke 执行路径继续补强。新增 `npm run apple-status:real-smoke -- --input /secure/apple-status-smoke.json` 和不含真实账号的 `scripts/fixtures/apple-status-smoke.example.json` 模板；线上填入一次性测试 Apple ID、密码、出口国家和 `expectedResultStatus` 后，脚本会真实打开 Apple 官方登录页、输入账号密码，并按页面结果分类为 `normal`、`need_verify`、`password_error`、`locked`、`risk` 或 `unknown`。默认预期 `normal`，也可以用故意错误密码并设置 `expectedResultStatus=password_error` 来验证乱填不会被判正常；脚本会要求 Apple 官方页面 URL、检测时间和页面摘要，不写数据库、不请求平台 API、不发送通知、不提交代码，但可能在 `.runtime` 写入 Playwright 会话。`npm run automation:full-ready` 的 `Operational repair order` 已新增 “Apple status real smoke rehearsal” 步骤，提醒先证明 Apple 官网登录分类，再创建正常 `check_status` 队列任务写入生产库证据。

补充验证记录：2026-07-01 PDT 真实能力矩阵的严格门禁结果已从纯日志尾部升级为结构化待办。`POST /api/ops/automation/full-readiness/run` 仍固定只运行只读 `scripts/full-automation-readiness.mjs`，不接收自定义命令、不写数据库、不登录 Apple、不请求平台业务 API；后端会从已脱敏输出中解析 `failedSections` 和 `repairSteps` 返回给前端。真实能力矩阵会直接显示“还没通过”和“修复顺序”，让线上人员能看见 Release Mode、生产库、Apple 出口、证据门禁、历史 normal 审计等具体缺口；这些结构化项只来自严格门禁输出，不算生产成功证据，也不能替代 `automation:full-ready` 通过。`check:capability-boundaries` 和 ops 单测已补防回退检查，避免以后又退回只能读长日志或把待办项误当作通过状态。

补充验证记录：2026-07-01 PDT 运维监控的 Worker / 存储 / 磁盘页签也接入同一份严格门禁结构化结果。点击“运行严格门禁”后，除了已脱敏 `outputTail`，页面会直接列出 `failedSections` 的“还没通过”项和 `repairSteps` 的“修复顺序”，方便从运维入口确认生产库、Apple 出口、真实 smoke、平台业务 API 和 `full_auto` 切换的下一步。该展示仍只读、只来自严格门禁输出，不会写入数据库或把未完成项标记为通过；`check:capability-boundaries` 已增加防回退检查。

补充验证记录：2026-07-01 PDT `scripts/full-automation-readiness.mjs` 已支持 `--json` 机器可读输出。普通 `npm run automation:full-ready` 仍输出人类可读门禁日志；`node scripts/full-automation-readiness.mjs --json` 会返回 `ok`、`results`、`failedSections`、`repairSteps` 和脱敏 `outputTail`，不写数据库、不登录 Apple、不请求平台业务 API。后台 `POST /api/ops/automation/full-readiness/run` 现在固定执行 `scripts/full-automation-readiness.mjs --json`，优先读取脚本原生结构化结果，只有异常时才兜底解析文本输出；这样页面上的“还没通过/修复顺序”不再依赖脆弱的人类日志格式。该 JSON 仍只是严格门禁报告，不能替代生产库证据、Apple 官网真实 smoke、平台 API smoke 或 `automation:full-ready` 整体通过。

补充验证记录：2026-07-01 PDT 平台业务 API smoke 已从单操作验证扩展为批量操作验证。`scripts/fixtures/platform-business-api-smoke.example.json` 现在默认包含 `order_sync`、`delivery_push`、`refund_query` 三类操作模板；`npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json` 仍兼容旧的单操作输入，但推荐使用 `operations` 数组一次验证每个平台当前需要的订单同步、发货回传、退款查询等操作。脚本会逐项真实调用后台 `POST /api/ops/platforms/:platform/business-api`，每项都要求 `requestCount>0`、`externalRequestSent=true`、2xx `httpStatus`、`operationConfigFingerprint` 和 `responseSuccessEvidence`；任意操作失败会导致 smoke 整体失败。该增强不替代真实平台凭据、沙箱/测试订单、生产库证据或 `automation:evidence-status:strict`，但能减少只跑一个发货接口就误以为 T1706 整个平台业务 API 已完成的风险。

补充验证记录：2026-07-01 PDT 平台业务 API smoke 已支持 `discoverOperations=true`。当输入文件未手写 `operations` 且开启该开关时，脚本会先只读调用后台 `GET /api/ops/platforms/:platform/authorization`，按当前保存的 `businessApiUrl` / `businessApiOperations` 自动生成待验证操作，然后逐项调用 `POST /api/ops/platforms/:platform/business-api`。自动发现模式下每个操作必须有输入 `idempotencyKeys.<operation>` 或平台模板里的 `idempotencyKeyTemplate`，否则会在发真实请求前失败，避免无幂等保护地重复推送订单、发货或退款查询。输入文件可用 `operationPayloads`、`operationMetadata` 和 `idempotencyKeys` 按操作补安全测试 payload；该能力仍只帮助减少手工漏测，不能替代真实平台凭据、沙箱/一次性测试订单、生产库证据和 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT `npm run automation:full-ready` 的 Apple 动作/余额执行器修复顺序文案继续收口。`Apple Action Worker Contract` 和 `Apple Balance Worker Contract` 通过时，现在只显示“protocol contract passed”，明确这只证明命令能启动并返回合法 JSON，不证明充值、取消订阅、改手机号、改密保、续费检查或 Apple 官网余额页读取已经生产可用；仍必须继续跑队列级 smoke，并从生产库读到当前配置指纹下的 Apple 官网页面成功证据。`check:capability-boundaries` 已补充防回退检查，避免以后又把协议检查通过误读成真自动化完成。

补充验证记录：2026-07-01 PDT 内置 Apple 动作 Worker 和余额 Worker 已补官方域名前置校验。`APPLE_ACTION_WORKER_SIGN_IN_URL`、`APPLE_ACTION_WORKER_CHECK_RENEWAL_URL`、`APPLE_BALANCE_WORKER_SIGN_IN_URL`、`APPLE_BALANCE_WORKER_BALANCE_URL` 都必须指向 `https://*.apple.com` 官方页面；误配到示例域名、中转页、HTTP 页面或非 Apple 域名时会直接返回 `failed` 和 `*_non_official_url`，不会继续打开页面、解析余额、命中续费文本或生成 Apple 页面证据。`check:capability-boundaries` 已补充防回退检查，避免以后用非官网页面冒充 Apple 官网动作/余额 evidence。

补充验证记录：2026-07-01 PDT Apple 官网状态 Worker 的登录入口也已补官方域名硬校验。后端 `apple-web-check.worker`、`npm run apple-web:runtime-check -- --strict --apple-login-page` 和 `npm run apple-status:real-smoke` 现在都要求 `APPLE_WEB_CHECK_SIGN_IN_URL` 或 smoke 输入 `signInUrl` 指向 `https://*.apple.com`；误配到示例域名、中转页、HTTP 页面或非 Apple 域名时会失败，不会继续网页登录、分类 `normal/password_error/need_verify` 或生成 Apple 官网证据。`check:capability-boundaries` 和 `apple-web-check.worker` 单测已补防回退检查，避免以后把非官网页面接入 ID 状态检测证据链。

补充验证记录：2026-07-01 PDT Apple 官方页面 URL 校验已前移到生产 env 门禁和 API 启动校验。`npm run prod:env:check` 与后端 `validateEnv` 现在会拒绝非 `https://*.apple.com` 的 `APPLE_WEB_CHECK_SIGN_IN_URL`、`APPLE_ACTION_WORKER_SIGN_IN_URL`、`APPLE_ACTION_WORKER_CHECK_RENEWAL_URL`、`APPLE_BALANCE_WORKER_SIGN_IN_URL`、`APPLE_BALANCE_WORKER_BALANCE_URL`、`APPLE_GIFT_CARD_BALANCE_QUERY_URL`。这样 `full_auto` 候选环境在启动前就会拦截示例域名、中转页或 HTTP 页面，避免等到 Worker/smoke 执行时才发现证据入口不是 Apple 官方页面；`scripts/apple-gift-card-balance-query.mjs` 也会在导入 Playwright 前拒绝非 Apple 官方余额页并返回失败行，不会访问错域名后生成“官网证据”。`check:capability-boundaries` 和 env 单测已补防回退检查。

补充验证记录：2026-07-01 PDT Apple 官网页面证据校验继续统一收紧为只接受 `https://*.apple.com`。独立状态检测、自动化任务人工回写、Apple 动作/余额生产诊断、`automation:evidence-status`、历史 normal 审计、动作/余额合同检查、状态/动作/余额任务 smoke 和 `apple-workers:real-smoke` 现在都会拒绝 `http://apple.com` 或 `http://*.apple.com` 这类非 HTTPS 证据；这类记录不会创建状态检测、不会把 Apple ID 标记为正常、不会点亮生产动作/余额证据，也不会让 full automation 门禁通过。`check:capability-boundaries`、状态检测/自动化任务/运维诊断单测已补防回退检查。

补充验证记录：2026-07-01 PDT 新增 `npm run apple-status:task-smoke -- --input /secure/apple-status-task-smoke.json`，用于验证 Apple 官网状态检测的后台队列、Worker 消费和数据库证据链。该脚本要求输入真实后台 API 地址、管理员 Bearer Token、已有一次性测试 Apple 账号记录 ID 和 `expectedResultStatus`；它会调用 `POST /api/apple/automation-tasks/batch-status-check` 创建一个真实 `check_status` 任务，轮询 `GET /api/apple/automation-tasks/:id`，并只在任务回写 `resultPayload.source=apple_web_worker`、`workerStatus=success`、`workerConfigFingerprint`、匹配预期的 `resultStatus` 和 Apple 官方 `applePageEvidence` 时通过。转人工、Worker 未消费、人工回写、占位结果、缺指纹、缺页面证据或结果状态不匹配都会失败。该 smoke 会写后台任务/日志/状态检测/审计记录，但不会创建 Apple 账号、不会自己输入 Apple 密码、不会请求平台 API，也不能替代 `automation:evidence-status:strict` 从生产库确认最终 full automation 证据。

补充验证记录：2026-07-01 PDT 新增 `npm run apple-balance:task-smoke -- --input /secure/apple-balance-task-smoke.json`，用于验证 Apple 余额查询的后台队列、Apple Balance Worker 消费和数据库证据链。该脚本要求输入真实后台 API 地址、管理员 Bearer Token、已有一次性测试 Apple 账号记录 ID，以及可选 `expectedBalance` / `expectedCurrency`；它会调用 `POST /api/apple/automation-tasks/batches/balance-check` 创建一个真实 `check_balance` 批次任务，轮询 `GET /api/apple/automation-tasks/:id`，并只在任务回写 `resultPayload.source=apple_balance_worker`、`workerStatus=success`、`workerConfigFingerprint`、非负 Decimal 余额和 Apple 官方 `applePageEvidence` 时通过。`system_snapshot`、转人工、Worker 未消费、人工回写缺证据、缺余额、缺指纹或预期余额/币种不匹配都会失败。该 smoke 会写后台任务/日志/审计记录，但不会创建 Apple 账号、不会自己输入 Apple 密码、不会请求平台 API，也不能替代 `automation:evidence-status:strict` 从生产库确认最终 full automation 证据。

补充验证记录：2026-07-01 PDT 新增 `npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json`，用于验证 Apple 高风险动作的后台队列、Apple Action Worker 消费和数据库证据链。该脚本要求输入真实后台 API 地址、管理员 Bearer Token、已有一次性测试 Apple 账号记录 ID、`taskTypes` 和安全 `inputPayloads`；它会调用 `POST /api/apple/automation-tasks` 创建真实 `topup`、`cancel_subscription`、`change_phone`、`change_security` 或 `check_renewal` 任务，轮询 `GET /api/apple/automation-tasks/:id`，并只在任务回写 `resultPayload.source=apple_action_worker`、`workerStatus=success`、`workerConfigFingerprint`、匹配任务类型的 `applePageEvidence.actionType` 和 Apple 官方页面证据时通过。默认模板只跑 `check_renewal`；`topup`、`cancel_subscription`、`change_phone`、`change_security` 会改变一次性测试账号，必须显式设置 `allowDestructiveActions=true` 才允许创建。转人工、Worker 未消费、缺指纹、缺官网页面证据、`actionType` 不匹配或预期 `resultState` 不匹配都会失败。该 smoke 会写后台任务/日志/审计记录，但不会创建 Apple 账号、不会自己输入 Apple 密码、不会请求平台 API，也不能替代 `automation:evidence-status:strict` 从生产库确认最终 full automation 证据。

补充验证记录：2026-07-01 PDT 新增 `npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json`，用于验证平台 OAuth refresh 的后台刷新接口、真实 token endpoint 请求、加密 Token 保存和 `oauth_token_refresh` 日志链路。该脚本要求输入真实后台 API 地址、管理员 Bearer Token 和平台 code，会调用 `POST /api/ops/platforms/:platform/oauth/refresh`；只有返回 `status=refreshed`、`tokenRefreshed=true`、脱敏授权摘要中存在 access token 尾号，且默认 `tokenExpiresAt` 为未来时间时才通过，可用 `requireRefreshToken=true` 要求刷新后仍有 refresh token。示例 token URL、缺 appKey、缺 refreshToken、请求前阻断、平台失败、后台返回 `status=failed` 或刷新后缺有效期都会失败。该 smoke 会写平台同步日志/审计日志并可能刷新平台 Token，但不会请求 Apple、不会发送 Telegram、不会调用平台订单/发货/退款业务 API、不会提交或部署；通过后仍需从能读取生产库的环境运行 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT `automation:evidence-status` 已新增 `platform_oauth_refresh` 严格证据检查，并且 OAuth refresh 成功日志会写入当前 `oauthRefreshConfigFingerprint`。该指纹来自 tokenUrl、clientIdParam、加密 App Key / App Secret 的哈希，不包含明文 Token。证据门只认同平台、当前授权配置更新时间之后、`syncType=oauth_token_refresh`、`status=success`、`requestCount>0`、`externalRequestSent=true`、当前 `oauthRefreshConfigFingerprint`、脱敏 access token 尾号和未来 `tokenExpiresAt` 齐全的日志；`authorization_config`、`oauth_start`、`oauth_callback`、旧指纹日志、缺指纹旧日志、`requestCount=0` 或已过期 token 日志不会点亮 full automation 证据。这样即使后台已经保存授权配置，也必须真实跑过当前配置的 refresh token endpoint 才能通过证据门。

补充验证记录：2026-07-01 PDT 真实能力矩阵“当前设置”已新增“平台 OAuth refresh 证据”卡片。该卡片只在本次页面会话运行严格门禁并通过，或本次 `automation:full-ready` 输出里出现 `platform_oauth_refresh: normal` 时显示绿色；保存授权配置、生成 OAuth 链接、OAuth callback、浏览器本地保存的旧严格门禁结果、旧指纹日志、`requestCount=0` 或 `externalRequestSent=false` 都不会点亮当前 refresh 证据。卡片会直接提示运行 `platform-oauth-refresh:smoke` 和 `automation:evidence-status:strict`，避免线上只看到平台已授权就误判 refresh token endpoint 已真实可用；`check:capability-boundaries` 已补防回退检查。

补充验证记录：2026-07-01 PDT `node scripts/full-automation-readiness.mjs --json`（或 `npm run --silent automation:full-ready -- --json`）已新增 `automationEvidenceChecks` 结构化字段，会把底层 `automation:evidence-status:strict` 输出的 `database`、Apple 官网状态、Apple 动作/余额、`platform_oauth_refresh`、`platform_business_api` 等证据项以 `{ key, status, message }` 形式返回。后台 `POST /api/ops/automation/full-readiness/run` 会继续执行固定只读脚本并脱敏该字段里的数据库 URL、token、password、key；真实能力矩阵和运维监控会优先读取结构化证据，只有旧结果没有该字段时才退回解析 `outputTail`。这减少了日志尾部截断导致证据项看不到的风险，但字段本身仍只是严格门禁报告，不能替代真实 Apple 官网 smoke、平台 OAuth refresh smoke、平台业务 API smoke 或生产库 `automation:evidence-status:strict` 通过。

补充验证记录：2026-07-01 PDT `scripts/automation-evidence-status.mjs` 已新增 `--json` 模式，直接输出 `checks`、`nextActions`、`envFiles`、`releaseMode` 和 `hardGate` 等结构化只读报告；普通命令仍保留人类可读输出。`node scripts/full-automation-readiness.mjs --json` 在运行 Automation Evidence Gate 时会给底层脚本追加 `--json`，并优先从该 JSON 读取 `automationEvidenceChecks`，只有旧文本输出才回退行解析。该模式仍不会启动浏览器、不会登录 Apple、不会请求平台业务 API、不会写数据库，也不会让数据库不可达、证据缺失或 `semi_auto` 变成通过。

补充验证记录：2026-07-01 PDT 真实能力矩阵和运维监控的严格门禁结果新增“证据项”结构化列表，直接展示 `automationEvidenceChecks` 中的 key、状态和脱敏消息，例如 `database:error`、`platform_oauth_refresh:warning` 或 `platform_business_api:normal`。页面仍保留失败段、修复顺序和脱敏输出尾部；证据项列表只提升可见性，不改变通过判定，也不会把旧本地门禁结果、配置项或缺生产库的错误当成真实通过。`check:capability-boundaries` 已补防回退检查，避免以后退回只能读长日志。

补充验证记录：2026-07-01 PDT 平台业务 API 必需操作覆盖已从 smoke 脚本延伸到后台授权响应和前端可见证据。`GET /api/ops/platforms/:platform/authorization` 现在返回 `businessApiRequiredOperations`、`businessApiMissingRequiredOperations` 和 `businessApiRequiredOperationCoveragePassed`，默认按 `order_sync`、`delivery_push`、`refund_query` 检查已保存 `businessApiOperations` 是否齐全，可用 `PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS` 按真实平台业务范围调整。平台授权弹窗会直接显示“必需操作/缺少操作”，缺项时提示不能声明订单、发货、退款 API 全链路已接通；真实能力矩阵的“平台 Adapter”和“当前设置”也会把缺必需操作作为橙色未完成项，即使某个已配置模板已有真实成功日志也不会显示为全平台证据齐全。该改动只提升可见性和防误判，不替代真实平台凭据、真实业务 API smoke、生产库证据或 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT 运维监控的“全自动上线待办”也接入平台业务 API 必需操作覆盖。`Worker / 存储 / 磁盘` 页签里的“平台订单 / 发货 / 退款 API 证据”现在会把 `businessApiMissingRequiredOperations` 作为硬缺口：只要任一平台缺 `order_sync`、`delivery_push`、`refund_query` 或当前 `PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS` 指定的操作，就显示“缺必需操作”和具体平台/操作，且 `platformBusinessApiEvidenceGatePassed` 继续为 false。这样运维入口不会只因为已配置模板都有成功日志，就漏掉未配置的订单同步或退款查询；仍需补齐模板、跑真实 `platform-business-api:smoke`，并从生产库通过 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT 平台业务 API 回执映射继续收紧。配置 `responseSuccessPath` 或 `responseCodePath` 后，如果没有显式配置 `responseSuccessValues` / `responseSuccessCodes`，后端只接受 true、ok、success、succeeded、completed、0、1、200 等标准成功值；`pending`、`unknown`、`queued` 这类非失败但也非成功的字段会写失败日志，`responseSuccessEvidence=null`，不会因为“字段非空”就把 HTTP 200 伪造成业务 API 成功。真实平台返回自定义成功状态时必须按文档显式填写成功值，再重新跑 `platform-business-api:smoke` 和生产库证据门禁。

补充验证记录：2026-07-01 PDT `npm run automation:full-ready` 的 Apple Web Runtime Preflight 在普通进程路径也显式追加 `--apple-login-page`。运行时脚本在 strict 模式本来就会打开 Apple 官方登录页，但聚合门禁现在把参数直接写在命令数组里，和专用 `apple-web-worker` 容器路径保持一致，线上排查时能明确看到全自动总门禁包含 Apple 登录页可达性检查。该预检仍不会输入 Apple ID 或密码，也不能替代真实测试账号登录、验证码接力、队列任务回写和生产库 `automation:evidence-status:strict` 证据。

补充验证记录：2026-07-01 PDT `node scripts/full-automation-readiness.mjs --json` 已新增 `appleWebRuntimeChecks` 结构化字段。聚合门禁会从 Apple Web Runtime Preflight 的 JSON 输出中提取 Playwright 包、Worker 开关、代理、sing-box、出口国家、会话目录、浏览器上下文和 Apple 登录页等检查项，并通过后端 `POST /api/ops/automation/full-readiness/run` 返回给真实能力矩阵和运维监控。页面现在会在严格门禁结果里直接展示“Apple 官网预检”列表，避免只靠截断日志判断为什么 Apple Web runtime 失败；这些检查仍只是前置运行时证据，不等于测试账号登录、状态识别、动作/余额回写或生产库证据已经通过。

补充验证记录：2026-07-01 PDT `node scripts/full-automation-readiness.mjs --json` 现在会把底层 `automation:evidence-status --json` 每个证据项的 `nextActions` 一并透传到后端和前端。真实能力矩阵与运维监控的“证据项”列表会直接显示数据库不可达、Apple 官网状态证据、动作/余额证据、平台 OAuth refresh、平台业务 API 等失败项的具体下一步，避免只看到 `database:error` 或 `platform_business_api:warning` 后还要翻长日志。该字段只用于修复指引，不改变 strict 判定，也不会把 evidence warning/error 降级为通过。

补充验证记录：2026-07-01 PDT Apple 出口配置的后台诊断和运维监控待办继续收紧。`GET /api/ops/apple-web-runtime` 的 `proxy_or_sidecar` 现在只有 `APPLE_WEB_CHECK_PROXY_SERVER` 或 `APPLE_WEB_CHECK_SING_BOX_API_URL` 存在时才显示正常；单独存在 sing-box 配置文件只作为可见线索，不能当成 `full_auto` 可控出口。运维监控“全自动上线待办”的“Apple 出口节点 / 代理”也同步只认可控出口加节点/国家声明，防止页面比 `automation:full-ready` strict 门禁更乐观。`check:capability-boundaries` 和 ops 单测已补防回退检查。

补充验证记录：2026-07-01 PDT 运维监控的“Apple 官网 Worker / Playwright”待办已改为按 `workerConsumerConfigured` 和 `worker_enabled` 诊断项判断消费者声明，而不是只看当前 API 进程的 `APPLE_WEB_CHECK_WORKER_ENABLED`。生产使用专用 `apple-web-worker` 容器时，API 进程可以不消费任务，页面会显示“专用 Worker 消费”，不会误报为 Worker 未开启；如果消费者声明冲突仍显示异常。该显示修复不代表 Apple 官网登录联调已通过，仍必须取得当前 Worker 指纹下的 Apple 官网页面证据并通过 `automation:full-ready`。

补充验证记录：2026-07-01 PDT 生产数据库诊断已接入结构化严格门禁结果。`npm run prod:db:diagnose -- --json` 现在会输出 `database_url`、`dns_lookup`、`tcp_connect` 和 `prisma_select_1` 检查项，并继续脱敏数据库连接串；`node scripts/full-automation-readiness.mjs --json` 会把这些检查透传为 `productionDatabaseChecks`。真实能力矩阵和运维监控的严格门禁结果现在会直接显示“生产库诊断”，区分 DNS、TCP 或 Prisma 哪一步失败，并展示每个失败项的 `nextActions`。这只提升可见性，数据库不可达仍会让 full automation 硬门禁失败，不能替代生产库可读证据、Apple 官网 smoke 或平台 API smoke。

补充验证记录：2026-07-01 PDT Apple 官网 runtime 预检继续收紧并去掉误挡。`npm run apple-web:runtime-check -- --strict --apple-login-page` 现在按 `APPLE_WEB_CHECK_PROXY_SERVER` 或 `APPLE_WEB_CHECK_SING_BOX_API_URL` 二选一判断可控出口；配置 sing-box sidecar 时不会再因为缺 Playwright proxy 被 strict 误挡，配置 Playwright proxy 时也不会因为缺 sing-box API 被 strict 误挡。脚本会把检测到的出口国家与 `APPLE_WEB_CHECK_GATEWAY_REGIONS` 对比，国家不在声明列表内会失败；缺出口配置、缺国家声明、跳过 IP 检测、Apple 登录页不可达、会话目录不可写或 Playwright 启动失败时都会输出结构化 `nextActions`，并经 `node scripts/full-automation-readiness.mjs --json` 透传到后台严格门禁结果。该修复仍只是前置运行时验收，不会输入 Apple ID 或密码，也不能替代真实测试账号 smoke、队列任务回写和生产库证据门禁。

补充验证记录：2026-07-01 PDT Apple 官网 runtime 预检已对 sing-box 控制端做真实只读探测。配置 `APPLE_WEB_CHECK_SING_BOX_API_URL` 后，`npm run apple-web:runtime-check -- --strict --apple-login-page` 会使用同 Worker 切换节点一致的 Clash API 路径 `GET /proxies/{APPLE_WEB_CHECK_SING_BOX_SELECTOR}` 读取 selector；只有控制端可访问、鉴权通过且返回 2xx，`sing_box_sidecar` 才显示 normal。控制端未启动、URL 错误、selector 不存在、401/403 鉴权失败或请求超时都会输出 error 和结构化 `nextActions`；输出只展示脱敏 `apiUrlMasked`，不会打印 `APPLE_WEB_CHECK_SING_BOX_API_SECRET`。如果生产只使用 `APPLE_WEB_CHECK_PROXY_SERVER`，未配置 sing-box 仍可通过代理路径；但一旦设置了 sing-box URL，就必须证明 sidecar 控制端真的可用，不能只靠环境变量存在冒充可控出口。

补充验证记录：2026-07-01 PDT 后台 Apple 官网运行时诊断同步接入 sing-box 控制端只读探测。`GET /api/ops/apple-web-runtime` 现在会在配置 `APPLE_WEB_CHECK_SING_BOX_API_URL` 时读取 `GET /proxies/{APPLE_WEB_CHECK_SING_BOX_SELECTOR}`，返回 `singBoxApiReachable`、`singBoxApiHttpStatus` 和脱敏 `singBoxApiProbeMessage`；控制端不可达、鉴权失败、selector 不存在或超时时，`proxy_or_sidecar` 显示 error，真实能力矩阵和运维监控的 Apple 出口待办不会再因为 URL 已填写而变绿。即使同时配置了 Playwright proxy，只要 sing-box URL 已配置但不可达，也会提示先修 sidecar 或移除该 URL，因为 Worker 会按配置尝试切换 selector。该诊断仍不触发 Apple 登录，不返回 API secret，不替代真实测试账号 smoke、队列任务回写和生产库证据门禁。

补充验证记录：2026-07-01 PDT 生产公网配置门禁继续收紧。`npm run prod:env:check` 的弱值识别已从 `example.com`、`localhost`、`127.0.0.1` 扩展到 `example.net`、`example.org`、`0.0.0.0`、`::1`、`.test`、`.invalid`、`placeholder` 和 `your-domain` 等常见占位/本机值，Apple 代理或 sing-box sidecar 的本机地址仍保留生产容器内合理部署例外。后端 `validateEnv` 也会在生产启动时拒绝 `APP_PUBLIC_URL` / `CORS_ORIGIN` 使用 HTTP、示例域名、本机地址或占位域名，并用同一套弱值规则检查生产密钥。这样后台页面填了“看起来像 URL”的占位值时不会再被当成生产设置已完成；`check:capability-boundaries` 和 env 单测已补防回退检查。该修复只证明配置入口不再假通过，仍不替代生产数据库可读、Apple 官网真实 smoke、平台 OAuth/API smoke 或 `automation:full-ready` 整体通过。

补充验证记录：2026-07-01 PDT 生产域名设置/审查入口已和生产 env 硬门禁统一口径。`npm run prod:env:set-domain` 现在会在写入 `.env.production` 前拒绝示例域名、本机地址、`.test`、`.invalid`、`placeholder` 和 `your-domain` 等值，并把帮助示例改为非示例域名；`npm run prod:env:review` 会用同一套弱值规则显示 `needs-real-value`；`npm run prod:env:init` 保留无参数生成骨架的能力，但如果显式传入 `--app-url` 或 `--cors-origin` 为占位/本机值会直接失败。发布阻塞提示、上线交接、部署和路线图文档也已去掉 `your-domain` 作为可执行示例。这样不会再出现“设置脚本允许写入，检查脚本才失败，页面看起来已经设置”的割裂；`check:capability-boundaries` 已补防回退检查。该修复仍只处理生产域名配置真实性，不代表 Apple 官网 Worker、动作/余额 Worker、平台 OAuth/API 或生产证据门禁已经完成。

补充验证记录：2026-07-01 PDT Apple 动作 Worker 和余额 Worker 的成功出口继续收紧。内置 `scripts/apple-action-worker.mjs` 在 `check_renewal` 命中选择器或期望文本后，仍必须先生成 `https://*.apple.com` 官方页面证据，缺失时返回 `failed` 和 `apple_action_worker_missing_official_success_evidence`，不会写 `success`；内置 `scripts/apple-account-balance-worker.mjs` 即使解析到余额，也必须生成 Apple 官方页面证据，缺失时返回 `failed` 和 `apple_balance_worker_missing_official_success_evidence`。这样即使 Apple 页面跳转异常、选择器误命中或页面 URL 无法归一化，也不会由 Worker 自己输出成功结果；后端成功写入和生产证据门仍继续二次校验。`check:capability-boundaries` 已补防回退检查。该修复不代表充值、取消订阅、改手机号、改密保或真实余额联调已完成，仍需真实测试账号、Apple 出口、队列 smoke 和生产库证据门禁通过。

补充验证记录：2026-07-01 PDT Apple 动作 Worker 和余额 Worker 又补了一层“登录页不能成功”的守卫。`trySignIn` 在看不到账号输入框时仍允许复用已有登录态，但后续进入续费页或余额页后会再次检查当前 URL 是否仍是 Apple 登录页、页面上是否仍有 Apple ID / 密码输入框；若仍停留在凭据输入页，动作 Worker 返回 `manual_required` + `apple_action_worker_still_on_sign_in_page`，余额 Worker 返回 `manual_required` + `apple_balance_worker_still_on_sign_in_page`，不会继续走选择器命中、期望文本命中或余额解析成功路径。这样能防止 Apple 会话过期、页面结构变化或登录跳转异常时，把登录页误当成账号页成功证据。`check:capability-boundaries` 已补防回退检查；该修复仍不能替代真实测试账号登录、验证码接力、Apple 出口节点、队列 smoke 和生产库证据门禁。

补充验证记录：2026-07-01 PDT Apple 官网成功证据校验继续收紧到后端、smoke 脚本和生产证据门禁。`normal` 状态、`check_balance` 成功、高风险 Apple 动作成功、历史 normal 审计以及 `automation:evidence-status:strict` 都会拒绝 `https://*.apple.com/sign-in`、`/auth`、`/authorize` 这类登录/授权页作为成功证据，避免自定义 Worker 或人工回写只拿到 Apple 登录页也把账号、余额或动作标成成功。`password_error`、`need_verify` 等异常状态仍可保留登录页/验证页作为异常证据；只有声明正常或成功时才要求进入账号、余额或动作结果页。该修复只是防止“登录页冒充成功”，仍不代表 Apple 出口节点、验证码接力、真实测试账号 smoke、平台 OAuth/API smoke 或生产库 `automation:evidence-status:strict` 已经通过。

补充验证记录：2026-07-01 PDT 平台 OAuth refresh smoke 继续收紧。`POST /api/ops/platforms/:platform/oauth/refresh` 现在会把本次写入的 `oauth_token_refresh` 日志一并返回给调用方；`npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json` 不再只看 `status=refreshed`、`tokenRefreshed=true` 和脱敏授权摘要，还要求返回日志为 `status=success`、`syncType=oauth_token_refresh`、`requestCount>0`、`metadata.externalRequestSent=true`，并带当前 `metadata.oauthRefreshConfigFingerprint`、`metadata.accessTokenTail` 和未来 `metadata.tokenExpiresAt`。这样即使后台接口摘要看起来刷新了，也不能绕过真实 token endpoint 请求日志和当前配置指纹证据；缺日志、`requestCount=0`、旧指纹、本地回调或配置保存记录都不会让 OAuth refresh smoke 通过。该修复仍不替代逐平台真实凭据、业务 API smoke 或生产库 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT 平台状态页的“真实执行”口径继续收紧。`oauth_token_exchange` 和 `oauth_token_refresh` 现在只作为授权 token / `tokenExpiresAt` 证据使用，不再计入 `GET /api/ops/platforms` 的最近真实执行、请求量、失败请求数或错误率；SQL 统计和 Prisma fallback 都会排除 `syncType/action=oauth_token_exchange`、`syncType/action=oauth_token_refresh`。这样不会因为 OAuth code 换 Token 或刷新 Token 成功，就把平台状态显示成订单同步、发货回传或退款查询 API 已经接通；平台业务 API 仍必须通过当前配置指纹下的 `platform_business_api` 真实成功日志、必需操作覆盖和生产库 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT Apple 动作任务级 smoke 新增覆盖率边界。`npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json` 会在输出中显示本次验证了 `N/5` 个 Apple 高风险动作；默认示例仍只跑安全的 `check_renewal`，通过后只证明所选任务的后台队列、Worker 和 Apple 官网页面证据链通过。输入新增 `requireFullCoverage`，设置为 `true` 时必须同时包含 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 五类任务，否则脚本在创建任务前失败。这样可以用默认模板做低风险起步 smoke，但关闭 T1702 或宣称 full automation 动作可用时，必须使用一次性可销毁测试账号、`allowDestructiveActions=true` 和 `requireFullCoverage=true` 跑满 5/5，并再通过生产库 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT 内置 Apple 动作 Worker 从“破坏性动作固定转人工”推进为“配方驱动的真实 Apple 官方页面执行路径”。`scripts/apple-action-worker.mjs` 现在支持 `APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON`、`APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON`、`APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON`、`APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON` 四类配方；每个配方必须使用 Apple 官方 HTTPS `startUrl` / `goto.url`、至少一个真实页面步骤，并配置 `successSelectors`、`successTexts` 或 `successTextFrom` 作为成功断言。破坏性动作仍默认安全关闭，必须同时满足配方存在、`APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true`、本次任务 payload 带确认字段（如 `confirmTopupAutomation=true`）后才会点击页面；缺任一条件都会返回 `manual_required`，不会伪造成功。动作/余额 Worker 的 `workerConfigFingerprint` 也已纳入 URL、selector、代理、会话目录、配方开关和配方 hash；配置变化后旧成功证据不会继续点亮当前生产证据。该修复仍需要真实 Apple 出口、一次性测试账号 5/5 队列 smoke 和生产库 `automation:evidence-status:strict` 通过后，才能关闭 T1702 或宣称 full automation。

补充验证记录：2026-07-01 PDT Apple 动作任务级 smoke 补上写库前真实执行预检。`npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json` 现在遇到 `topup`、`cancel_subscription`、`change_phone`、`change_security` 会在调用后台创建任务前同时检查 `allowDestructiveActions=true`、`APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true`、对应 `APPLE_ACTION_WORKER_*_RECIPE_JSON` 为有效 Apple 官方页面配方、以及本次 `inputPayloads.<taskType>` 带对应 `confirm...Automation=true`。缺配方、配方无成功断言、配方 URL 不是 Apple 官方 HTTPS、未开启配方执行开关或未带确认字段时，脚本会直接失败且不写后台任务；这样不能再用“队列任务已创建/等待 Worker”冒充充值、取消订阅、改手机号、改密保已经真实可用。该修复仍需要一次性测试账号跑满 5/5、真实 Apple 出口和生产库 `automation:evidence-status:strict` 通过后，才能关闭 T1702。

补充验证记录：2026-07-01 PDT 平台业务 API smoke 继续收紧。`npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json` 现在会在调用后台前扫描输入文件，发现 `replace_with_*`、`your-admin-api.example.com`、`example.com/.net/.org`、`.test`、`.invalid` 或 `placeholder` 等模板占位值就直接失败，不会拿示例后台地址、示例平台 code 或示例订单参数发起 smoke。成功证据也新增校验 `log.metadata.action=platform_business_api`，并要求 `responseSuccessEvidence` 至少包含 `mode`、`field` 和 `value`，防止其他类型平台日志或缺字段的成功摘要被误当成业务 API 真实联调。该修复仍不替代真实平台凭据、真实 URL、签名、测试订单、生产库证据和 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT 生产等效 smoke 输入占位值拦截已统一。新增 `scripts/smoke-input-guard.mjs`，并接入 `apple-status:real-smoke`、`apple-workers:real-smoke`、`apple-status:task-smoke`、`apple-action:task-smoke`、`apple-balance:task-smoke`、`platform-oauth-refresh:smoke`、`platform-business-api:smoke`。这些脚本现在会在启动浏览器、创建后台任务、刷新 Token 或请求外部平台前扫描输入 JSON；发现 `replace_with_*`、`your-admin-api.example.com`、`example.com/.net/.org`、`.test`、`.invalid` 或 `placeholder` 等模板值会直接失败，不会用示例账号、示例后台地址、示例平台 code 或示例订单参数产生“看起来跑过”的 smoke 记录。该修复只防止模板误跑，真实通过仍必须依赖一次性 Apple 测试账号、真实平台凭据、真实出口节点和生产库 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT OAuth refresh 证据口径补齐到文档和门禁提示。`platform-oauth-refresh:smoke` 与 `automation:evidence-status:strict` 已要求成功日志同时满足 `syncType=oauth_token_refresh` 和 `metadata.action=oauth_token_refresh`，并且有 `requestCount>0`、`externalRequestSent=true`、当前 `oauthRefreshConfigFingerprint`、`accessTokenTail` 和未来 `tokenExpiresAt`；现在 API 文档、能力矩阵和 strict 门禁 nextActions 也同步写明 action 条件。这样不会让其他同 syncType 或手工补写但 action 不匹配的日志被误解为 refresh token 已真实可用。

补充验证记录：2026-07-01 PDT Apple 官网 Worker 部署边界文档继续修正。`docs/APPLE_ID_WEB_CHECK_WORKER.md` 已去掉“条件未齐就临时关闭 `APPLE_WEB_CHECK_WORKER_ENABLED`”的旧建议，改为生产模板默认保留 Worker 入口或专用 Worker 声明；缺 Playwright、sing-box、美国出口、测试账号联调或当前配置指纹下的 Apple 官网证据时，任务只能等待 Worker、返回 `manual_required` 或转人工，不能通过关闭 Worker、系统快照或人工备注伪造成成功。只有独立 `apple-web-worker` 容器模式下，普通 API 进程才由 compose overlay 关闭消费并声明专用 Worker；专用 Worker 容器本身必须保持 `APPLE_WEB_CHECK_WORKER_ENABLED=true`。

补充验证记录：2026-07-01 PDT 全自动严格门禁的浏览器本地历史继续收紧。`fullAutomationReadinessHistory` 现在只读取 24 小时内完成的 `FullAutomationReadinessRunResult`，时间无效、未来时间异常或超过 24 小时的本地记录会自动从 `localStorage` 清除；真实能力矩阵和运维监控也把提示改为“本浏览器 24 小时内保存的上次运行结果”。该历史仍只用于复查脱敏输出，不能点亮平台 OAuth/API 证据，也不能替代本次页面会话运行严格门禁、生产库 `automation:evidence-status:strict` 或生产等效环境 `automation:full-ready` 通过。

补充验证记录：2026-07-01 PDT 严格门禁历史的前端标签继续防误读。真实能力矩阵和运维监控的状态标签已从“上次通过”改为“24小时内上次通过”，最终严格门禁待办也使用同一标签；如果本地 `localStorage` 里的严格门禁结果结构损坏、JSON 解析失败或时间戳无效，前端会清理该本地记录并按未运行处理。这样不会让旧浏览器缓存、损坏缓存或长期未刷新的通过记录继续显示成可用证据。

补充验证记录：2026-07-01 PDT `npm run check:capability-boundaries` 已补严格门禁历史的行为检查。脚本会在内存中模拟浏览器 `localStorage`，转译并实际执行 `fullAutomationReadinessHistory.ts`，确认 24 小时内的新结果会被保留并解析结构化证据项，损坏 JSON、缺关键字段、超过 24 小时或未来时间异常的本地历史都会返回 `null` 并删除缓存。这样以后改页面或缓存逻辑时，不能只靠“24小时内上次通过”的文案过关，行为退回也会被门禁拦住。

补充验证记录：2026-07-01 PDT 新增 `npm run automation:smoke-inputs-check`，用于全自动真实 smoke 前的安全输入预检。该命令只读检查 `/secure/apple-status-smoke.json`、`/secure/apple-status-task-smoke.json`、`/secure/apple-balance-task-smoke.json`、`/secure/apple-action-task-smoke.json`、`/secure/apple-worker-smoke.json`、`/secure/platform-oauth-refresh-smoke.json` 和 `/secure/platform-business-api-smoke.json` 是否存在、是否仍含占位值、Apple 动作是否 5/5 覆盖且 `requireFullCoverage=true`、破坏性动作是否有 Apple 官方页面配方和确认字段、平台业务 API 是否覆盖 `order_sync` / `delivery_push` / `refund_query`。它不会登录 Apple、不会请求平台 API、不会写数据库，也不会打印 token、密码或 Apple ID 明文；通过只代表真实 smoke 输入准备完整，仍必须继续运行各 smoke 和生产库 `automation:evidence-status:strict`。`automation:full-ready` 的修复顺序和 `check:capability-boundaries` 已接入该预检，防止用半套 smoke 输入或示例模板冒充 full_auto 验收准备完成。

补充验证记录：2026-07-01 PDT `automation:full-ready -- --json` 已新增 `smokeInputChecks` 结构化字段，并在执行总门禁时以 advisory 方式运行 `scripts/full-automation-smoke-inputs-check.mjs`。默认缺 `/secure/*.json` 时不会把该预检伪装成通过，而是把每个缺失输入文件、占位值或覆盖不足项返回给后端和前端；但该 advisory 检查本身不替代生产库证据，也不会在当前配置已有生产成功证据时反向卡住硬门禁。后台 `POST /api/ops/automation/full-readiness/run` 会脱敏返回 `smokeInputChecks`，真实能力矩阵和运维监控会显示“Smoke 输入预检”列表，避免线上只看到 `outputTail` 长日志却不知道缺哪个真实 smoke 输入文件。

补充验证记录：2026-07-01 PDT 新增 `npm run automation:smoke-inputs:init`，用于把仓库内不含真实凭据的 `scripts/fixtures/*smoke.example.json` 初始化到 `/secure/*.json`。该命令会创建安全目录、尽量设置目录 `0700` 和文件 `0600`，默认跳过已有文件，只有显式 `--overwrite` 才会覆盖；如果宿主机不能创建 `/secure`，会返回结构化错误，可改用 `--dir /path/to/secure-smoke-inputs` 并把同一目录传给后续 `automation:smoke-inputs-check` 和真实 smoke。它只生成占位模板，不会登录 Apple、不会请求平台 API、不会写数据库，也不会让 `automation:smoke-inputs-check` 通过。线上仍必须填入真实一次性 Apple 测试账号、后台 Token、平台凭据、幂等键和安全测试订单，再运行 `automation:smoke-inputs-check`、各真实 smoke、生产库 `automation:evidence-status:strict` 和 `automation:full-ready` 后才能宣称 full_auto。

补充验证记录：2026-07-01 PDT 新增 `npm run automation:smoke-inputs:plan`，用于读取 `/secure/*.json` 或 `--dir /path/to/secure-smoke-inputs` 中的 smoke 输入并输出脱敏待填字段清单。该命令只打印 JSON 路径、缺失字段和 full_auto 覆盖提醒，不打印 Apple ID、密码、后台 Token、平台凭据或订单 payload 值；它不会登录 Apple、不会请求平台 API、不会写数据库，也不会让 `automation:smoke-inputs-check` 通过。当前本机已在 `/Users/wangchao/.secure/apple-business-smoke-inputs` 生成 7 个模板，`automation:smoke-inputs:plan -- --dir /Users/wangchao/.secure/apple-business-smoke-inputs --json` 会显示 7 项仍处于 `needs_real_values`，下一步是按清单填真实一次性测试数据后再运行预检和真实 smoke。

补充验证记录：2026-07-01 PDT `automation:full-ready -- --json`、`POST /api/ops/automation/full-readiness/run`、真实能力矩阵和运维监控已接入 `smokeInputFillPlan`。严格门禁结果会把 `automation:smoke-inputs:plan` 的脱敏待填字段列表结构化返回，后台页面显示“Smoke 待填字段”，直接列出缺文件、JSON 错误、占位路径、必填缺失、full_auto 覆盖提醒、传参名和环境变量名；同时继续保留“Smoke 输入预检”用于展示文件/占位/覆盖率预检结果。该展示仍只读，不登录 Apple、不请求平台 API、不写数据库，也不会把模板或候选值当成 full_auto 通过证据；线上仍必须填真实一次性测试数据、跑 `automation:smoke-inputs-check`、各真实 smoke 和生产库 `automation:evidence-status:strict`。

补充验证记录：2026-07-01 PDT smoke 输入目录配置继续收口。新增 `FULL_AUTOMATION_SMOKE_INPUT_DIR`，用于给 `automation:smoke-inputs:init`、`automation:smoke-inputs:plan`、`automation:smoke-inputs-check` 和 `automation:full-ready` 指定同一个安全目录；单项 `--*-input` 参数和单项环境变量仍优先，统一目录只作为 `/secure` 的集中替代。`.env.example` / `.env.production.example` 只写目录占位，不保存 Apple ID、密码、后台 Token、平台凭据或订单 payload。这样线上如果不能创建 `/secure`，可以设置一个安全目录后让严格门禁和预检读取同一批真实 smoke 文件，避免模板已经填到自定义目录但 full-ready 仍去默认 `/secure` 找文件；该目录配置不等于 smoke 通过，仍必须填真实值、跑预检、跑真实 smoke 和生产库证据门禁。

补充验证记录：2026-07-01 PDT 7 个真实 smoke 命令也接入同一个安全输入目录。`apple-status:real-smoke`、`apple-status:task-smoke`、`apple-balance:task-smoke`、`apple-action:task-smoke`、`apple-workers:real-smoke`、`platform-oauth-refresh:smoke` 和 `platform-business-api:smoke` 现在按 `--input`、单项 `*_SMOKE_INPUT`、`FULL_AUTOMATION_SMOKE_INPUT_DIR/默认文件名` 的顺序读取输入；没有单项路径时会默认找 `apple-status-smoke.json`、`apple-status-task-smoke.json`、`apple-balance-task-smoke.json`、`apple-action-task-smoke.json`、`apple-worker-smoke.json`、`platform-oauth-refresh-smoke.json`、`platform-business-api-smoke.json`。这样线上只要把同一个安全目录配置到 `FULL_AUTOMATION_SMOKE_INPUT_DIR`，预检、严格门禁待办和实际 smoke 命令就不会各找各的路径。该目录兜底仍不会让占位模板通过；所有脚本仍会在登录 Apple、创建任务、刷新 Token 或请求平台 API 前拦截示例值，真实通过仍必须依赖一次性测试账号、真实后台 Token、平台测试订单、当前配置指纹和生产库证据门禁。

补充验证记录：2026-07-01 PDT 严格门禁结果补充显示当前 smoke 输入目录。`automation:full-ready -- --json` 现在会把 `automation:smoke-inputs:plan` 解析到的 `defaultTargetDir` 透传为 `smokeInputDefaultTargetDir`；后端 `POST /api/ops/automation/full-readiness/run`、真实能力矩阵、运维监控和 24 小时本地历史都会展示“Smoke 输入目录”。这样线上点击“当前设置/运行严格门禁”后可以直接看到当前读取的是 `/secure` 还是 `FULL_AUTOMATION_SMOKE_INPUT_DIR` 指向的自定义目录，不必只从日志尾部或单个文件路径里判断。该字段只是路径可见性，不代表真实 smoke 输入已填好或 full_auto 已通过。

补充验证记录：2026-07-01 PDT 真实能力矩阵的“当前设置”区和运维监控的“Worker / 存储 / 磁盘”资源页已把 `Smoke 输入目录` 做成常驻配置卡片。未运行严格门禁时页面会明确显示“未运行严格门禁”，不会在前端猜 `/secure` 或自定义目录；运行后才展示后端实际读取到的 `FULL_AUTOMATION_SMOKE_INPUT_DIR` 或 `/secure`，并汇总 smoke 待填/预检异常数量。该卡片只提升线上排查可见性，不会把 24 小时本地历史、目录存在、模板文件或候选输入当成 full_auto 通过证据。

补充验证记录：2026-07-01 PDT Smoke 输入目录卡片继续补齐“下一步命令”可见性。真实能力矩阵的当前设置卡片会在待填/预检异常时直接显示 `npm run automation:smoke-inputs:plan && npm run automation:smoke-inputs-check`，未运行或目录未返回时显示 `npm run automation:full-ready`；运维监控资源页也新增“Smoke 下一步”。这些命令提示只帮助线上排查按同一目录继续跑 plan/check/full-ready，不会把待填模板、旧浏览器历史或目录存在当作真实 Apple/平台 smoke 通过。

补充验证记录：2026-07-01 PDT 后台新增安全的 Smoke 输入模板初始化入口。`POST /api/ops/automation/smoke-inputs/init` 只运行固定脚本 `scripts/full-automation-smoke-inputs-init.mjs --json`，默认不覆盖已有文件，只把仓库内示例模板复制到 `/secure` 或 `FULL_AUTOMATION_SMOKE_INPUT_DIR`，返回 `validForSmoke=false` 并脱敏路径/输出，同时写入 `ops.automation.smoke_inputs.init` 操作日志；真实能力矩阵和运维监控可点击“初始化 Smoke 模板”，成功后自动刷新严格门禁。该动作不会登录 Apple、不会请求平台 API、不会写业务数据库、不会填真实账号/Token，也不会让 full_auto 通过；后续仍必须人工填真实一次性测试数据，运行 `automation:smoke-inputs-check`、各真实 smoke 和生产库证据门禁。

补充验证记录：2026-07-01 PDT 后台新增 Smoke 输入填写计划入口。`POST /api/ops/automation/smoke-inputs/plan` 只运行固定脚本 `scripts/full-automation-smoke-inputs-plan.mjs --json`，真实能力矩阵和运维监控都可以点击“查看填写计划”，直接看到每个 `/secure/*.json` 缺哪些必填字段、哪些 JSON 路径仍是占位值、哪些 full_auto 覆盖项还缺确认。接口会脱敏 `defaultTargetDir`、`fillPlan`、`nextActions` 和输出尾部，并写入 `ops.automation.smoke_inputs.plan` 操作日志；它不登录 Apple、不请求平台 API、不写业务数据库、不保存真实账号/Token，也不会把“字段看起来齐了”当成 full_auto 通过。计划无异常后仍必须继续跑 `automation:smoke-inputs-check`、各真实 smoke、生产库 `automation:evidence-status:strict` 和最终 `automation:full-ready`。

补充验证记录：2026-07-01 PDT 后台新增 Smoke 输入只读预检入口。`POST /api/ops/automation/smoke-inputs/check` 只运行固定脚本 `scripts/full-automation-smoke-inputs-check.mjs --json`，真实能力矩阵和运维监控都可以点击“运行 Smoke 预检”，直接看到当前 `/secure` 或 `FULL_AUTOMATION_SMOKE_INPUT_DIR` 下 7 个真实 smoke 输入文件是否缺失、是否仍含占位值、Apple 动作和平台业务 API 覆盖是否完整。接口返回会脱敏 `defaultTargetDir`、`checks`、`nextActions` 和输出尾部，并写入 `ops.automation.smoke_inputs.check` 操作日志；它不登录 Apple、不请求平台 API、不写业务数据库，也不会把预检通过当成 full_auto 通过。预检通过后仍必须继续跑各真实 smoke、生产库 `automation:evidence-status:strict` 和最终 `automation:full-ready`。

补充验证记录：2026-07-01 PDT 生产 smoke 输入目录的 env 门禁继续收紧。`FULL_AUTOMATION_SMOKE_INPUT_DIR` 现在会被 `npm run prod:env:check` 和后端 `validateEnv` 识别并校验；生产环境中该值必须是应用仓库外的绝对安全目录，不能使用相对路径、仓库 `tmp`、`/tmp` 或 `/var/tmp`，避免把本地临时模板目录误认为线上真实 smoke 输入目录。`npm run prod:env:review` 也会在公开值区显示该目录路径；未显式设置时会显示默认 `/secure`，但仍不会打印 Apple ID、密码、后台 Token、平台凭据或 smoke JSON 内容。该收紧只保证目录配置口径清楚，不代表 smoke 输入已填真实值，也不能替代 `automation:smoke-inputs-check`、各真实 smoke 和生产库证据门禁。

补充验证记录：2026-07-01 PDT `automation:full-ready` 和 `prod:env:set-mode` 的候选环境链路继续收紧。`scripts/full-automation-readiness.mjs` 现在会读取 `PROD_ENV_FILE` 指向的生产 env 文件，仍保留外部进程环境变量最高优先级；`scripts/set-production-release-mode.mjs` 在写入 `FIRST_RELEASE_MODE=full_auto` 前会把候选 env 写入临时 `0600` 文件，用它先跑 `scripts/validate-production-env.mjs`，再以候选 env 启动 `scripts/full-automation-readiness.mjs --json`。完整门禁失败时，脚本只输出脱敏失败段和下一步，不写 `.env.production`，避免出现“env 前置项看起来齐了就切 full_auto”的假上线状态。

补充验证记录：2026-07-01 PDT `npm run prod:env:review` 的“当前设置”可见性继续收口。输出新增 `Automation runtime values` 区，直接显示 `APPLE_WEB_CHECK_WORKER_ENABLED`、专用 Worker 声明、进程角色、出口国家、Apple 动作/余额 Worker 命令和 strict 开关；`APPLE_WEB_CHECK_PROXY_SERVER` 与 `APPLE_WEB_CHECK_SING_BOX_API_URL` 只显示 `configured` / `missing` / `needs-real-value` 状态，不打印真实 URL、密码、Token 或控制端参数。当前本机 `.env.production` 已把 `FULL_AUTOMATION_SMOKE_INPUT_DIR` 指向 `/Users/wangchao/.secure/apple-business-smoke-inputs`，因此 `automation:smoke-inputs-check` 能读到 7 个模板文件，但仍会因占位 Apple 账号、后台 Token、平台参数等真实值未填而失败；这只修复“看不到当前设置/目录不一致”，不代表 full_auto 已通过。

补充验证记录：2026-07-01 PDT Smoke 输入三条后台操作链路继续对齐。`scripts/full-automation-smoke-inputs-init.mjs` 和 `scripts/full-automation-smoke-inputs-plan.mjs` 现在与 `scripts/full-automation-smoke-inputs-check.mjs` 一样按 `inherited process env > .env.production > .env` 加载环境，并在 JSON 输出返回 `envPrecedence` 与 `envFiles`。这样真实能力矩阵/运维监控里的“初始化 Smoke 模板”“查看填写计划”“运行 Smoke 预检”和 `automation:full-ready` 会默认读取同一个 `FULL_AUTOMATION_SMOKE_INPUT_DIR`；不会再出现模板初始化写到 `/secure`、填写计划或严格门禁却读取自定义目录的错位。该修复只保证路径口径一致，仍不会填真实 Apple 账号、后台 Token、平台凭据或让预检通过。

补充验证记录：2026-07-01 PDT Smoke / full-ready 的 env 来源证据已贯通到后台页面。`POST /api/ops/automation/full-readiness/run`、`/smoke-inputs/init`、`/smoke-inputs/plan` 和 `/smoke-inputs/check` 会保留脚本返回的 `envPrecedence` 与脱敏 `envFiles`，审计日志也会记录 `.env` / `.env.production` 的存在状态和 key/apply 计数；真实能力矩阵和运维监控结果卡片新增“Env 来源”行，本地 24 小时 full-ready 历史也会保留该信息。这样刷新页面或查看操作日志时能确认当前 Smoke 目录来自继承进程环境还是 `.env.production`，但仍不会打印任何 env 值、账号、密码、Token 或 smoke JSON 内容。

补充验证记录：2026-07-01 PDT Smoke 输入结果页继续减少日志依赖。真实能力矩阵和运维监控在“查看填写计划”和“运行 Smoke 预检”结果卡片里新增顶层“下一步”列表，直接展示脚本返回的 `nextActions`，包括填真实值、运行 `automation:smoke-inputs-check`、执行真实 smoke 和生产库证据门禁等动作；这些下一步仍是只读/指导信息，不会替用户填写 Apple 账号、后台 Token、平台凭据，也不会把预检通过当成 full_auto 通过。

补充验证记录：2026-07-01 PDT Smoke 输入填写计划继续补齐每项真实执行命令。`automation:smoke-inputs:plan` 的每个 `fillPlan` 项现在会返回并在后台显示 `smokeCommand`，例如 Apple 官网状态真实登录、Apple 队列任务、Apple 余额/动作 Worker、平台 OAuth refresh 和平台业务 API smoke 对应的 `npm run ... -- --input <当前安全目录文件>`。该命令只作为填完真实值后的下一步提示，接口和页面仍然只读、脱敏、不登录 Apple、不请求平台 API、不写业务库；能看到命令不代表 smoke 已经执行，更不代表 full_auto 通过，仍必须先跑 `automation:smoke-inputs-check`、再跑各真实 smoke 和生产库证据门禁。

补充验证记录：2026-07-01 PDT `automation:full-ready -- --json` 的 `smokeInputFillPlan` 也同步透传每项 `smokeCommand`。这样后台只运行严格门禁、不单独点击“查看填写计划”时，也能在 Smoke 待填字段里看到每个文件填完后该跑哪条真实 smoke 命令。后端会继续脱敏命令里的 token/password/key/secret，页面只展示命令模板和当前安全输入路径；该字段仍不是执行结果，不能替代 `automation:smoke-inputs-check`、真实 smoke 和生产库证据门禁。

补充验证记录：2026-07-01 PDT `automation:full-ready -- --json` 新增顶层 `nextActions`。它会把硬失败段和 advisory 未通过段的下一步动作去重汇总，后端 `POST /api/ops/automation/full-readiness/run` 会继续脱敏后返回该字段，真实能力矩阵和运维监控也会在严格门禁结果里显示“下一步”。该字段仍只是修复指引，不会执行 smoke、不写数据库、不切 `FIRST_RELEASE_MODE=full_auto`，最终仍以各真实 smoke、生产库证据门禁和 `automation:full-ready` 全部通过为准。

补充验证记录：2026-07-01 PDT `npm run release:blockers -- --json` 现在会输出真实 JSON。结构化报告包含 `ok/status`、`counts`、`blockers`、`deferredItems`、`evidenceWarnings`、生产 env / 生产库 / Git / 自动化证据检查摘要、env 加载来源和最终门禁命令；普通 `npm run release:blockers` 的人类可读输出保持不变。JSON 输出会继续脱敏 token/password/key/secret 和数据库 URL 密码，仍是只读报告，不写数据库、不发送通知、不提交代码，也不能替代 `npm run release:ready` 或 full automation 真实证据门禁。

补充验证记录：2026-07-01 PDT 上线检查清单新增“实时发布阻塞报告”入口。后台 `POST /api/ops/release/blockers/run` 只运行固定脚本 `scripts/release-blockers.mjs --json`，返回脱敏后的阻塞项、半自动可后补项、证据警告、env 来源和最终门禁命令；前端 `LaunchAuditView` 会按“必须先处理 / 半自动可后补 / 证据警告”分层展示。该入口不接受自定义命令、不写数据库、不发通知、不改发布模式，也不会把半自动 deferred、生产库不可达或 full automation 证据缺失显示成通过；最终仍必须以 `npm run release:ready`、生产库门禁、真实 smoke 和 `automation:full-ready` 全部通过为准。

补充验证记录：2026-07-01 PDT 真实能力矩阵的 Apple 动作/余额 Worker 口径已对齐当前内置默认执行器架构。页面不再写成“配置 `APPLE_BALANCE_WORKER_COMMAND` / `APPLE_ACTION_WORKER_COMMAND` 后才会调用外部执行器”，而是明确默认已有内置 Worker 起点，也可显式配置命令；入口存在只代表可消费任务，不代表 Apple 页面动作或官网实时余额已验收。显式禁用 Worker 时才退回系统快照/人工核实，生产通过仍必须依赖当前配置指纹下的 `applePageEvidence`、合同检查、真实 smoke 和 `automation:full-ready`。`check:capability-boundaries` 已补防回退检查，避免页面文案再次把内置起点、系统快照和生产证据混在一起。

补充验证记录：2026-07-01 PDT 发布阻塞报告继续补齐“下一步/修复顺序”可见性。`npm run release:blockers` 的人类可读输出和 `--json` 结构化报告现在都会输出去重后的 `nextActions` 与 `repairSteps`，把生产库证据、Git 基线、自动化证据、Telegram 后补和最终 `release:ready` 门禁串成可执行顺序；后台 `POST /api/ops/release/blockers/run` 会脱敏后透传，`LaunchAuditView` 在实时发布阻塞报告里直接展示。该链路仍是只读报告，不写数据库、不登录 Apple、不请求平台 API、不改发布模式，也不会把 semi_auto deferred 或生产证据缺失当成上线通过；它只让“还没做完什么、下一步跑什么”在页面上看得见。

## Phase 19 - V2 后台即时导航体验

- [x] T1901 重构 V2 启动外壳、路由预取、分级内存查询与零白屏切换

说明：T1901 仅调整 V2 前端运行机制，不修改后端 API、数据库、权限模型和业务规则。同步启动外壳会持续到路由和高频组件就绪；十个 V2 页面使用 15 秒、60 秒、5 分钟和 30 秒分级新鲜期。其最初使用全页面 KeepAlive 保留页面状态，现已由 Phase 24 LOAD-03 替换为真实数据查询缓存与订单录入单页草稿保留。后台刷新不会清空已有数据；选项请求跨页面共享，写操作成功后精确失效相关查询范围。新增 `acceptance:v2-navigation-performance`，覆盖桌面、移动端、弱网资源/API 延迟、点击反馈、空白帧、回访重复请求和表单状态连续性。

## Phase 20 - V2 免费汇率定时采集与保留

- [x] T2001 实现 Supabase 免费版每 30 分钟汇率采集和最近一个月数据保留

说明：T2001 只启用 V2 Binance/OKX 汇率联网能力，不启用 Apple 官网、加卡或续费自动化。
Supabase `pg_cron` 通过 `pg_net` 调用独立密钥保护的 Edge Cron 接口；数据库原子抢占
`nextRunAt`，避免多实例重复采集。清理函数只删除超过一个月、已结束且未被加卡记录引用的联网采集
证据；人工汇率记录和账务引用快照不删除。部署时仍须在 Supabase Edge Function Secrets 与 Vault
配置同一份 Cron 密钥，并核验 Cron job、首次真实采集和清理日志。

## Phase 21 - V2 选项设置即时切换

- [x] T2101 实现九类选项批量预热、查询缓存与无空白切换

说明：T2101 扩展现有 `GET /api/id-business-v2/options/bootstrap`，使用单个 Prisma transaction
读取九类选项默认第一页及分类总数，并通过 `listsByType` 一次返回。前端把 bootstrap 数据预填到
5 分钟内存查询缓存，类型切换命中缓存时不再请求普通列表接口；手动刷新和选项写操作仍会强制刷新或
失效相关缓存。未命中缓存的筛选、分页和排序请求会保留已提交表格，并在 120ms 后显示明确加载层，
避免远程请求期间提前销毁表格。性能验收覆盖 600ms API 延迟下的缓存切换、动态列、无空白、手动
刷新和快速连续切换，不修改登录、权限、数据库结构或其他业务页面。

## Phase 22 - V2 页面统一加载标准

- [x] T2201 建立 V2 全页面统一加载状态、共享边界与强制门禁

说明：T2201 统一现有及未来全部 V2 路由页面的加载方式。路由资源加载保留外壳；首次无成功数据使用
统一骨架；缓存命中不显示加载闪烁；已有内容的刷新、筛选、分页和页签请求超过 120ms 后才显示区域
反馈，失败时继续保留最后成功数据。T2201 最初通过 `useV2ModuleRefresh` 注册激活刷新，现已由
Phase 24 LOAD-03 全量替换为承载真实响应的 `useV2ModuleQuery`；页面和独立数据区域统一使用
`V2AsyncRegion`。`check:v2-loading-standard` 已加入根检查和
CI，禁止 V2 页面重新使用 `v-loading`、`el-skeleton`、直接拼装 loading 状态或页面专用加载遮罩。
旧后台保持冻结，不迁移其现有加载实现，也不允许新增旧后台页面。本任务不修改后端 API、数据库、
权限或业务规则。

## Phase 23 - V2 数据表单字段单行化

- [x] T2301 统一 V2 桌面数据表字段并清理业务数字排序

说明：T2301 仅整改 V2，旧后台继续冻结。桌面数据表按“一列一个业务字段、单元格单行显示”拆分，
通过横向滚动、文本省略和溢出提示容纳更多列；移动端继续使用卡片，但不再显示业务排序值。客户、
ID、订单和开通记录的数字 `sortOrder` 已从 Prisma、DTO、服务、前端类型、导入导出及审计快照中
删除，默认改用稳定业务字段排序；表示升降序的 `sortOrder=asc|desc` 查询参数继续保留。选项设置的
排序列、排序表单和默认顺序完整保留。新增 `check:v2-table-standard` 并加入根检查，阻止组合表头、
桌面堆叠单元格和业务数字排序字段回归。

## Phase 24 - V2 加载架构渐进重构

- [x] V2-LOAD-01 启动链路、鉴权门和 Element Plus 加载重构
- [x] V2-LOAD-02 真实数据查询缓存基础设施及订单/续费两个页面试点
- [x] V2-LOAD-03 其余 V2 页面迁移、草稿状态分离和 KeepAlive 策略调整
- [x] V2-LOAD-04 统一加载视觉、内容形状骨架和单一反馈策略
- [x] V2-LOAD-05 意图预取、Chunk 恢复、性能埋点和完整行为验收

说明：Phase 24 按任务编号逐项替代 T1901/T2201 的旧加载实现，每轮只完成一个任务。LOAD-01 先让
Vue 应用壳在鉴权和路由完成前挂载，建立幂等会话门、Element Plus 官方按需加载、单次 Chunk 恢复
及可测量的启动时序；旧后台兼容插件继续只服务冻结的旧入口。LOAD-02 至 LOAD-05 分别处理真实业务
数据缓存、草稿与 KeepAlive、加载视觉和完整预取/性能验收，未进入对应任务前不得提前混改。

V2-LOAD-01 完成记录（2026-07-28 PDT）：V2 入口改为核心静态依赖完成后立即挂载，鉴权与首个路由由
六态 Boot Gate 接管；`ensureSessionReady` 统一会话单飞和身份代际隔离，身份变化会中止旧请求、清空
查询缓存并重建路由内容。Element Plus 改用官方 resolver 按需引入，V2 不再引用旧后台异步组件插件
或整套工作区预加载。生产构建预算为初始 CSS 5.76KB gzip、JS/modulepreload 108.46KB gzip、最大
页面 Chunk 15.94KB gzip；`/login` 生产预览从 52 个请求降至 22 个。600ms 鉴权延迟和一次路由
Chunk 失败已用浏览器网络模拟验证；真实账号完整验收因本地 API 与 5374 管理端未启动而未宣称通过。

V2-LOAD-02 完成记录（2026-07-29 PDT）：查询缓存改为“身份代际 + scope + 规范化查询 key”隔离，
同 key 并发读取单飞，不同筛选 key 不再通过固定请求通道互相取消；失效会中止旧读取并以 revision
阻止迟到响应回写。`useV2ModuleQuery` 直接持有真实远程数据，订单与续费页面已迁移，筛选、排序和
分页期间保留最后成功内容，成功空列表仍为 resolved，失败保留旧内容并提供重试。订单与续费
bootstrap 的引用选项独立缓存 5 分钟，选项、客户和 Apple ID 写操作会精确失效关联选项 scope。
新增查询缓存 6 项单元测试；管理端 24 项测试、typecheck、lint、V2 loading 检查和生产构建通过。
生产预算为初始 CSS 5.76KB gzip、JS/modulepreload 109.46KB gzip；生产预览模拟验收通过查询 key
回访命中、慢筛选旧内容保留、刷新失败不清屏和续费回访零重复请求。真实账号/API 浏览器段因本地
正式 API 未运行而未验证，保留到 V2-LOAD-05 完整验收。

V2-LOAD-03 完成记录（2026-07-29 PDT）：十个 V2 路由页已全部改用承载真实响应的
`useV2ModuleQuery`，使用身份代际、scope 和规范化查询 key 共享最后成功数据；缓存同步水合确保页面
卸载后回访不闪骨架，请求切换会中止旧读取并拒绝迟到响应。服务端数据与界面草稿已分离，只有订单
录入通过显式 manifest 声明 KeepAlive，其他列表的筛选、分页、页签、抽屉和弹窗随页面卸载；汇率
轮询也只在组件挂载期间存活。管理端 33 项测试、typecheck、lint、V2 loading、manual runtime、
module architecture、table standard 和生产构建均通过；生产预算为初始 CSS 5.76KB gzip、
JS/modulepreload 109.39KB gzip，共 11 个页面 Chunk。真实本地数据库、正式 V2 API 和生产预览的
浏览器验收已通过：真实登录/API 读取叠加 300ms API 延迟、120ms 资源延迟，覆盖十个页面、缓存
回访、一次 503 刷新失败保留、一次路由 Chunk 失败恢复、订单草稿保留、普通筛选重置和移动端；
全程空白帧为 0，页面可见根节点最多 1 个。本任务未修改后端响应结构、数据库、表或迁移。

V2-LOAD-04 完成记录（2026-07-29 PDT）：20 个 V2 异步区域已全部显式使用共享内容形状骨架，覆盖
`table`、`form`、`metrics`、`settings`、`detail`、`cards`、`inline` 七种真实布局；加载状态不再
内置同一套筛选栏和表格假骨架，桌面与 390px 移动端均占满真实内容区域。已有内容的读取请求超过
120ms 后只显示区域顶部细进度线，刷新按钮只禁用；全局“后台更新中”、按钮 loading、浮动刷新卡片
和旋转指示器不会与同一次读取重复出现。首次加载、首次失败、成功空状态和保留内容刷新失败互斥，
读屏文案及减少动态效果均由共享组件处理。管理端 39 项测试、typecheck、lint、V2 loading、manual
runtime、module architecture、table standard 和生产构建通过；生产预算保持初始 CSS 5.76KB gzip、
JS/modulepreload 109.39KB gzip、11 个页面 Chunk。真实登录/API 浏览器验收叠加 300ms API 延迟和
120ms 资源延迟，确认表格、表单、设置和汇率指标骨架、唯一刷新反馈、503 失败保留、缓存回访、
移动端及减少空白帧策略均通过；全程空白帧为 0、可见页面根节点最多 1 个。宽屏表单、读取刷新和
移动表格三张视觉证据保存在 `qa-artifacts/v2-load04-*.png`。本任务未修改后端响应结构、数据库、
表或迁移。

V2-LOAD-05 完成记录（2026-07-29 PDT）：菜单和全局搜索只在悬停、键盘聚焦或按下时预取目标路由
代码；悬停与聚焦有短意图延迟并支持取消，省流量、离线、2G、后台标签页和触摸悬停不会推测预取，
预取过程不请求业务 API，也不占用当前页读取反馈。导航性能拆分为 `route-start`、
`route-code-ready` 和 `route-data-ready`，真实数据就绪同时记录 `memory-cache` 或 `network`
来源，并以导航代际阻止旧路由迟到响应污染新指标。首次启动 Chunk 失败按 build id 每个会话最多
自动重载一次；同构建重复失败进入可恢复降级态，稳定页面的导航失败保留当前内容并只显示一个路由
错误，用户主动重试后以目标地址重新建立模块上下文。全局运行时错误边界已排除由路由负责的动态
模块错误，避免同一故障升级为第二个致命错误。

生产构建保持初始 CSS 5.76KB gzip、JS/modulepreload 110.23KB gzip和 11 个页面 Chunk。真实 API
与生产预览浏览器验收覆盖鉴权延迟、意图预取取消、预取失败静默、首次与重复 Chunk 失败、桌面和
390px 移动端十个页面、内容形状骨架、单一读取反馈、503 保留内容、缓存回访和导航分阶段指标；
全程空白帧为 0、可见页面根节点最多 1 个，典型网络首访数据就绪约 405 至 566ms，内存缓存回访约
31 至 52ms。专用一次性数据库验收继续通过订单草稿切页保留、普通页面临时状态卸载、刷新清空与
浏览器存储边界；Stage 8 通过真实余额消费、原子开通、不可变账本、幂等、脱敏和无敏感审计闭环。
同步清理了验收脚本中已删除的订单业务排序字段和旧 FormData 入账契约，避免测试与现行 JSON API
冲突。管理端 51 项单测、typecheck、lint、加载、手工运行、模块、表格、权限、UI、隔离检查和
格式校验均通过；一次性验收数据库已删除。本任务未修改正式 API、数据库 Schema、表或迁移。

## Phase 25 - V2 固定操作列稳定性

- [x] V2-ACTION-01 重构 ID 行操作并建立固定列防裁切验收

说明：V2-ACTION-01 只调整 ID 录入的桌面固定操作列和移动卡片操作入口，不修改后端 API、数据库、
权限或敏感访问审计。桌面保留“敏感资料”“编辑”两个核心操作，把启用/停用和删除收入口径一致的更多
菜单；验收必须检查操作按钮相对固定单元格的边界，不能只检查是否越出浏览器视口。

V2-ACTION-01 完成记录（2026-07-29 PDT）：ID 桌面固定操作列改为“敏感资料 + 编辑 + 更多”，
启用/停用和删除进入键盘可操作的下拉菜单，移动卡片复用同一组件。1992×900、1440×900、
1024×768、390×844 四档生产预览验收均确认操作组无自身溢出、按钮未越出固定单元格或卡片边界，
Esc 可关闭菜单并把焦点保留在触发按钮，移动端最小点击高度为 44px；三档新增截图已写入
`qa-artifacts/v2805-accounts-actions-*.png`。账户改动定向 lint、管理端 typecheck、24 项单测、V2
loading/table 标准和生产构建通过；全量 lint 被同期加卡记录改动中的 4 个未使用变量阻断。完整
V2805 在后续加卡抽屉旧占位符定位处超时，导航性能验收在既有订单页新鲜期重复请求断言处失败；
这些无关失败均未作为本任务通过证据，也未修改后端 API、数据库、权限或审计。

## Phase 26 - V2 ID 录入汇率成本联动

- [x] V2-ACCOUNT-RATE-01 增加汇率列并按余额乘汇率自动计算人民币成本

说明：本任务只调整 V2 ID 录入页面、CSV 导入导出和前端 Decimal 字符串计算，不修改后端 API、
数据库、权限或账务流水结构。汇率最多保留 8 位小数，人民币成本按半入规则保留 4 位小数；已有记录
由余额和人民币总成本反算汇率，余额为 0 时列表不展示可误解的汇率。人民币成本仍作为唯一持久化的
余额成本总额，避免汇率与成本形成两份可能冲突的数据。
