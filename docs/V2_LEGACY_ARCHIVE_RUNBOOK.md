# V2 旧业务只读归档与回滚手册

## 当前边界

V2806 只归档旧 Apple ID、兑换码、旧客户、旧来源平台和旧发货模板业务。以下数据继续作为共享运行
基础保留：

- 登录、用户、角色、权限和会话安全
- 审计日志、敏感访问记录和附件元数据
- 通知、运行参数、维护配置、数据任务和运维日志
- 全部 `id_business_v2_*` 表

旧业务表不删除。旧页面保留查询能力，旧 API 的 `GET/HEAD/OPTIONS` 继续可用；`POST/PUT/PATCH/
DELETE` 在 `LEGACY_BUSINESS_READ_ONLY=true` 时统一返回 HTTP 423 和
`LEGACY_BUSINESS_READ_ONLY`。

## 归档命令

```bash
npm run acceptance:v2-stage2806 -- --json
```

脚本按“外部进程环境变量 > `.env.production` > `.env`”选择 `DATABASE_URL`，只读扫描源库并执行：

1. 列出旧业务、共享运行和 V2 三类表。
2. 计算每张表的行数和不可逆内容指纹。
3. 使用与源库主版本一致的 `pg_dump` 生成完整 `public` 应用 schema 与数据备份。
4. 启动一次性 PostgreSQL 容器，严格执行 `pg_restore --exit-on-error`。
5. 比对恢复前后全部表的行数、指纹、外键数量、无效外键和触发器数量。
6. 清理一次性恢复数据库和容器，保留 `0600` 备份、SHA-256 和 JSON 报告。

Supabase 的 `auth`、`storage` 等供应商管理 schema 不属于本应用 Prisma 数据，不包含在该应用备份。

## 2026-07-26 证据

- 源库：PostgreSQL 17.6，51 条已完成 Prisma migration。
- 应用表：88 张，其中旧业务 34 张、共享运行 38 张、V2 16 张，未分类表 0。
- 备份：
  `.runtime/v2806/application-public-2026-07-26T21-48-41-370Z.dump`
- SHA-256：`b18d4e7ff302c74a874e252383193682e487a79dcf86236165059c9df80c840a`
- 恢复：88/88 张表匹配，表内容指纹一致，差异表 0。
- 关系：198 个外键一致，无效外键 0；25 个触发器一致。
- 附件：数据库元数据 0 条；本机两个 API 上传卷均为 0 个文件。

报告：
`.runtime/v2806/v2806-archive-report-2026-07-26T21-48-41-370Z.json`

## 生产冻结

当前公网 API 由 AWS 服务器上的 PM2 进程 `mairuanjian-api` 承载，不使用本机两个 Compose API
容器。部署前必须先以远端 PM2 工作目录的 `.env` 为准，自动核对唯一生产数据库：

```bash
npm run acceptance:v2-stage2806:authority -- --json
```

该命令通过 `.deploy/local-deploy.env` 中现有 SSH 配置执行只读核验，不修改远端文件、不重启服务、
不输出数据库账号密码。它要求同时满足：

1. 远端 PM2 进程在线、工作目录和 API 入口正确，服务器本机健康接口返回 200。
2. 远端 `.env` 的脱敏数据库目标与归档报告一致；若一个使用 Supabase 直连、另一个使用 Supabase
   pooler，则必须从直连主机和 pooler 用户名分别推导出相同的 Supabase 项目标识单向哈希。
3. 数据库名称、主版本、88 张应用表、16 张 V2 表、198 个外键和 25 个触发器与归档证据一致，
   且 34 张旧业务表的内容指纹必须完全一致。
4. 本地归档备份 SHA-256 与报告一致。

任一项失败就返回非零退出码，并明确禁止部署或切换数据库。

共享会话、审计日志和 V2 运行数据在归档后仍可正常变化。门禁会把全库、共享表和 V2 表的指纹变化
记录为 `observedDrift`，但只有 Supabase 项目身份、表结构关系或旧业务 34 表指纹不一致才会阻断。

2026-07-26 当前检查发现：

- 有效发布环境解析到 Supabase `postgres` 数据库。
- 2026-06-19 保存的 AWS 环境副本使用 Supabase pooler，且尚未包含旧业务只读开关；这只是过期
  线索，不作为远端实时证据。
- 本机 `ai-api-1` 和 `apple-business-prod-api-1` 都解析到 Compose 内的
  `postgres:5432/apple_business`。
- AWS 控制台确认承载服务的唯一 EC2 实例当天重新启动并取得新公网地址；原
  `.deploy/local-deploy.env` 地址已过期。新地址已通过现有 SSH 密钥只读验证，并已写回被 Git
  忽略、权限为 `0600` 的本机私密部署配置。
- `npm run acceptance:v2-stage2806:authority -- --json` 已通过远端实时核验：PM2
  `mairuanjian-api` 在线、服务器本机健康 200、Supabase 直连与 pooler 项目标识哈希一致、88 张
  表和 16 张 V2 表完整、34 张旧业务表指纹一致、198 个外键有效、25 个触发器一致。
- 共享会话/审计和 V2 汇率表存在预期运行漂移；旧业务表漂移为 0。生产 `.env` 尚未设置
  `LEGACY_BUSINESS_READ_ONLY` 和 `LEGACY_BUSINESS_FROZEN_AT`，因此仍未冻结。

在上述 `authority` 命令全部通过前，不重启生产进程、不切换 `DATABASE_URL`、不进入 V2807。

权威库和运维通道已经确认。下一步只能在明确批准生产部署后执行：备份远端 `.env`、原子写入只读
开关和 UTC 冻结时间、部署当前 API、重启 PM2，并运行下方生产 HTTP 验收。

确认数据源后，在实际生产 API 环境显式设置：

```text
LEGACY_BUSINESS_READ_ONLY=true
LEGACY_BUSINESS_FROZEN_AT=<UTC ISO-8601 冻结时间>
```

部署后必须用真实管理员会话验证：

```text
GET 旧业务列表                         -> 200
POST/PATCH/DELETE 旧业务               -> 423 LEGACY_BUSINESS_READ_ONLY
POST/PATCH/DELETE /id-business-v2/*    -> 按权限正常执行，不得返回归档 423
登录、权限、审计和附件共享接口          -> 按权限正常执行
```

生产 HTTP 验收使用仓库外、权限为 `0600` 的短期管理员 Token 文件。先从
`scripts/fixtures/v2806-production-freeze-smoke.example.json` 创建
`/secure/v2806-production-freeze-smoke.json`，填入公网 API、预期域名、短期 Token 和本次部署的
UTC 冻结时间，再运行：

```bash
npm run acceptance:v2-stage2806:production -- \
  --input /secure/v2806-production-freeze-smoke.json \
  --json
```

脚本读取旧列表并要求三类旧写请求返回 `423 LEGACY_BUSINESS_READ_ONLY`，同时对不存在的 V2 客户
UUID 发起安全删除探针并要求 404，证明 V2 写路由没有被旧归档拦截；它不会创建或删除业务记录。
Token 不进入命令行、日志或仓库，验收完成后立即撤销短期 Token 并删除安全输入文件。

只有生产实例验证通过、冻结时间已记录且用户确认备份位置后，V2806 才能勾选完成。

## 回滚

只读冻结本身不改历史表。紧急恢复旧业务写入时：

1. 保留当前数据库和归档文件，不覆盖、不删除。
2. 将生产 API 的 `LEGACY_BUSINESS_READ_ONLY` 临时改为 `false` 并重启实际生产 API。
3. 验证旧 GET 和一条受控测试写请求，确认审计日志正常。
4. 如需恢复数据库，先把 dump 恢复到新的隔离数据库并重复 88 张表核对。
5. 只有核对通过且已有当前库的二次备份，才允许在维护窗口切换 `DATABASE_URL`；禁止直接对现库
   `pg_restore --clean`。

V2807 删除旧菜单和无依赖代码后，回滚还需要重新部署 V2806 版本代码；历史数据库表始终保留。
