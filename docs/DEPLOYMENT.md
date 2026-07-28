# 部署与上线流程

## 1. 当前部署定位

AWS/EC2 后端已经退役，不再是本项目的发布目标。当前拓扑与证据边界：

- 数据库：独立 Supabase PostgreSQL 项目，通过 `DATABASE_URL` 连接。
- 前端：本地 V2 已验证；Cloudflare Pages 可继续作为前端托管方案。
- 后端 API：本地 V2 已验证；新的长期公网 API 主机尚未配置，不能宣称公网生产后端已就绪。
- 旧 AWS 地址、旧 `damatong.net` 域名和旧 Supabase 项目由 V2 环境校验明确拒绝。

`scripts/deploy-pm2-api.sh` 只保留为非 AWS Linux 主机的通用 SSH/PM2 发布能力。脚本要求
`.deploy/local-deploy.env` 显式配置 `SERVER_PROVIDER`，并拒绝 `aws`、`amazon` 和 `ec2`。
新的非 AWS 主机未确认前，不执行：

```bash
npm run deploy:api
```

未来接入新主机并完成发布后，必须至少看到：

- `/api/health/ready` 返回 200。
- 受保护的新接口未登录时返回 401，而不是 `Cannot POST ...` 或 404。

例如：

```text
POST /api/apple/automation-tasks/batches/status-check -> 401
POST /api/apple/automation-tasks/batches/balance-check -> 401
```

这表示公网后端已经加载了新版路由；登录后的业务请求才会继续进入权限和业务校验。

## 1.1 Docker Compose 生产底座

生产 Compose 使用外部 Supabase 数据库，不再创建 PostgreSQL 容器：

- `DATABASE_URL`：Supabase PostgreSQL 连接串
- `redis`：Redis 7
- `minio`：附件对象存储
- `api`：NestJS 后端
- `admin`：Nginx 托管 Vue 管理后台，并代理 `/api`

这套 Compose 配置仍保留为非 AWS 主机的生产底座、镜像构建和等效验收参考。数据库不会随
Compose 启动或删除，API 必须通过生产环境中的 `DATABASE_URL` 连接 Supabase。

本文件只定义生产部署底座和上线检查流程，不代表已经接入真实 Apple ID 自动化 Worker、真实物理备份执行器。

从当前开发状态推进到正式上线的完整执行顺序见：

```text
docs/ROADMAP_TO_LAUNCH.md
```

首版发布当天按一页纸交接清单执行：

```text
docs/FIRST_RELEASE_HANDOFF.md
```

## 2. 生产文件

- `docker-compose.prod.yml`：生产服务编排
- `docker-compose.apple-worker.yml`：Apple 官网检查 Worker 独立编排；普通 API 默认也可消费任务，生产只保留一个消费实例
- `.env.production.example`：生产环境变量模板
- `apps/api/Dockerfile`：后端生产镜像
- `apps/api/Dockerfile.worker`：Apple 官网检查 Worker 镜像，包含 Playwright Chromium runtime
- `apps/admin/Dockerfile`：前端生产镜像
- `deploy/nginx/admin.conf`：Admin 容器内 Nginx 配置
- `deploy/nginx/edge-ssl.example.conf`：服务器外层 HTTPS 反代示例
- `scripts/deploy-smoke.sh`：上线后健康烟测
- `scripts/init-production-env.mjs`：生成 `.env.production` 强随机密钥骨架，不打印密钥
- `scripts/validate-production-env.mjs`：生产 `.env.production` 必填项、占位值和弱配置校验；`FIRST_RELEASE_MODE=full_auto` 时还会硬性要求 Apple 官网 Worker 开关、出口代理/sidecar、出口国家、动作 Worker 和余额 Worker 配置存在；如果配置 `FULL_AUTOMATION_SMOKE_INPUT_DIR`，必须是应用仓库外的绝对安全目录，不能使用仓库 `tmp` 或系统临时目录冒充生产 smoke 输入目录
- `scripts/production-env-review.mjs`：只读生产环境变量审查，只展示公开值、`FULL_AUTOMATION_SMOKE_INPUT_DIR` 配置路径或默认 `/secure`、Apple/动作/余额 Worker 运行时摘要、Apple 代理/sing-box 是否配置和密钥状态；代理 URL、密钥和 smoke 输入内容不会打印
- `scripts/set-production-release-mode.mjs`：安全设置生产 `FIRST_RELEASE_MODE`，只支持 `semi_auto` 或 `full_auto`；写入 `full_auto` 前会用候选 env 先跑生产 env 校验和完整 `automation:full-ready`，未通过就拒绝写入
- `scripts/backup-postgres.sh`：本地/自建 PostgreSQL 兼容备份；不作为 Supabase 生产备份证据
- `scripts/restore-postgres.sh`：PostgreSQL 恢复，默认有确认保护
- `scripts/verify-postgres-restore.sh`：PostgreSQL 备份恢复演练，恢复到临时库并自动清理
- `scripts/acceptance-launch-local.sh`：本地等效上线验收总入口，串行执行质量、业务、安全、备份、恢复演练和 Git 提交前安全检查；设置 `REQUIRE_PROD_ENV=1` 或 `REQUIRE_MANUAL_GATES=1` 时会先执行 `npm run release:ready`，不能绕过发布阻塞项聚合报告
- `scripts/launch-status.mjs`：上线状态速览，只读检查 Phase 16/17/18 未完成项、生产环境变量状态和 Git 状态；环境优先级为外部进程环境变量 > `.env.production` > `.env`
- `scripts/manual-gates-status.mjs`：上线手工门禁核验，检查生产 env、上线检查清单；环境优先级为外部进程环境变量 > `.env.production` > `.env`；`FIRST_RELEASE_MODE=semi_auto` 时 Telegram 真实测试可后补
- `scripts/record-launch-checklist.mjs`：记录上线检查清单手工项证据，拒绝将常见密钥写入证据；环境优先级为外部进程环境变量 > `.env.production` > `.env`，避免把生产上线证据写入本地开发库
- `scripts/release-review.mjs`：只读发布审查聚合，普通模式集中输出上线状态、手工门禁、清单项和 Git 候选文件摘要；strict 模式作为 `npm run release:ready` 发布就绪硬门禁。`semi_auto` 下如果自动化证据未通过，脚本会在汇总中保留 warning；这只允许半自动首版继续，不能证明 full automation 已生产可用。
- `scripts/release-blockers.mjs`：只读输出当前上线阻塞项、处理动作、验证命令和证据记录命令；环境优先级为外部进程环境变量 > `.env.production` > `.env`，避免本地开发数据库或 Worker 配置冒充生产证据
- `scripts/automation-evidence-status.mjs`：只读核验 Apple 官网状态、Apple 动作、Apple 余额、平台 OAuth refresh 和平台业务 API 是否已有当前配置指纹下的真实成功证据；平台 OAuth refresh 只认 `oauth_token_refresh`、`requestCount>0`、`externalRequestSent=true`、当前 `oauthRefreshConfigFingerprint`、脱敏 access token 尾号和未来有效期的成功日志，`authorization_config`、`oauth_start`、`oauth_callback`、旧指纹日志和 `requestCount=0` 日志不会点亮证据；环境优先级为外部进程环境变量 > `.env.production` > `.env`，不会登录 Apple、不会请求外部平台、不会写数据库；`--strict`、`FIRST_RELEASE_MODE=full_auto` 或 `AUTOMATION_EVIDENCE_REQUIRE=true` 时会作为硬门禁返回失败退出码
- `scripts/full-automation-readiness.mjs`：`npm run automation:full-ready` 的全自动硬门禁聚合入口，会要求 `FIRST_RELEASE_MODE=full_auto`，并串行运行生产有效环境校验、生产库 DNS/TCP/Prisma 只读诊断、Apple 官网运行时严格预检、Apple 动作/余额 Worker 合同检查、自动化证据硬门禁和历史 `normal` Apple ID 官网证据审计；专用 Apple Worker 模式下会进入 `apple-web-worker` 容器执行运行时预检，避免普通 API 进程冒充 Worker 验收；失败时会输出 `Failed sections and next actions` 汇总每个失败段的修复动作，并输出 `Operational repair order` 修复顺序；追加 `--json` 时会返回机器可读的 `failedSections`、`repairSteps` 和脱敏 `outputTail`，供后台只读展示；环境优先级为外部进程环境变量 > `PROD_ENV_FILE` 指定文件或 `.env.production` > `.env`，不会登录 Apple、不会请求平台业务 API、不会写数据库
- `scripts/full-automation-smoke-inputs-check.mjs`：`npm run automation:smoke-inputs-check` 的全自动 smoke 输入预检入口，只读检查 `/secure/apple-status-smoke.json`、`/secure/apple-status-task-smoke.json`、`/secure/apple-balance-task-smoke.json`、`/secure/apple-action-task-smoke.json`、`/secure/apple-worker-smoke.json`、`/secure/platform-oauth-refresh-smoke.json` 和 `/secure/platform-business-api-smoke.json` 是否存在、是否还含示例占位值、Apple 动作是否 `requireFullCoverage=true` 且 5 类动作全覆盖、平台业务 API 是否覆盖 `order_sync` / `delivery_push` / `refund_query`。该命令不会登录 Apple、不会请求平台 API、不会写数据库，也不会打印 token、密码或 Apple ID 明文；通过只代表真实 smoke 输入准备完整，仍必须继续运行各 smoke 和 `automation:evidence-status:strict`。
- `scripts/apple-status-task-smoke.mjs`：Apple 官网状态任务级 smoke，会通过后台 API 创建一个真实 `check_status` 队列任务，轮询任务详情，并只在 `resultPayload.source=apple_web_worker`、`workerStatus=success`、`workerConfigFingerprint`、预期 `resultStatus` 和 Apple 官方 `applePageEvidence` 全部存在时通过。该命令会写后台任务、任务日志、状态检测和审计记录，但不会创建 Apple 账号、不会自己输入 Apple 密码、不会请求平台业务 API、不会提交或部署。
- `scripts/apple-balance-task-smoke.mjs`：Apple 官网余额任务级 smoke，会通过后台 API 创建一个真实 `check_balance` 批次任务，轮询任务详情，并只在 `resultPayload.source=apple_balance_worker`、`workerStatus=success`、`workerConfigFingerprint`、非负 Decimal 余额和 Apple 官方 `applePageEvidence` 全部存在时通过。`system_snapshot`、转人工、缺余额、缺官网页面证据或缺当前 Worker 指纹都会失败。该命令会写后台任务、任务日志和审计记录，但不会创建 Apple 账号、不会自己输入 Apple 密码、不会请求平台业务 API、不会提交或部署。
- `scripts/apple-action-task-smoke.mjs`：Apple 高风险动作任务级 smoke，会通过后台 API 创建真实动作任务，轮询任务详情，并只在 `resultPayload.source=apple_action_worker`、`workerStatus=success`、`workerConfigFingerprint`、匹配任务类型的 `applePageEvidence.actionType` 和 Apple 官方页面证据全部存在时通过。默认模板只跑 `check_renewal`；`topup`、`cancel_subscription`、`change_phone`、`change_security` 会改变一次性测试账号，必须显式设置 `allowDestructiveActions=true` 才能创建。该命令会写后台任务、任务日志和审计记录，但不会创建 Apple 账号、不会自己输入 Apple 密码、不会请求平台业务 API、不会提交或部署。
- `scripts/platform-oauth-refresh-smoke.mjs`：平台 OAuth refresh 生产等效 smoke，会通过后台 `POST /api/ops/platforms/:platform/oauth/refresh` 真实调用已配置的 OAuth token endpoint、保存加密后的新 Token，并只在接口返回 `status=refreshed`、`tokenRefreshed=true`、脱敏授权摘要包含 access token 尾号和有效期时通过；示例 Token URL、缺 App Key、缺 refresh token、请求前阻断、平台失败或后台返回 `status=failed` 都会失败。该命令会写 `platform_sync_logs` / `audit_logs`，可能刷新平台 Token，只能在沙箱或一次性测试平台授权上运行。
- `scripts/platform-business-api-smoke.mjs`：平台业务 API 生产等效 smoke，支持旧单操作输入、推荐的 `operations` 批量输入，以及 `discoverOperations=true` 自动读取后台当前授权配置里的 `businessApiUrl` / `businessApiOperations`；可用 `requiredOperations` 或 `PLATFORM_BUSINESS_API_SMOKE_REQUIRED_OPERATIONS` 强制本次 smoke 覆盖订单同步、发货回传、退款查询等必需操作，示例默认要求 `order_sync`、`delivery_push`、`refund_query`。自动发现到的操作必须有输入幂等键或模板 `idempotencyKeyTemplate`。每个操作都会通过后台真实调用已配置的平台业务 API，任意操作缺少真实请求、2xx HTTP、当前配置指纹、成功回执证据或必需操作覆盖都会整体失败。该命令会写 `platform_sync_logs` / `audit_logs`，可能刷新平台 Token，只能在沙箱或一次性测试订单上运行。
- `scripts/apple-action-worker-contract-check.mjs`：Apple 高风险动作 Worker 合同检查；环境优先级为外部进程环境变量 > `.env.production` > `.env`，只发送合成任务，不登录 Apple，不写数据库
- `scripts/apple-balance-worker-contract-check.mjs`：Apple 余额 Worker 合同检查；环境优先级为外部进程环境变量 > `.env.production` > `.env`，只发送合成余额任务，不登录 Apple，不写数据库
- `scripts/git-readiness.mjs`：Git 基线提交前检查，防止私有环境变量、备份、上传文件、构建产物、Telegram Bot Token 或常见密钥误提交；`--verbose` 可输出候选文件摘要，便于首次提交审查
- `scripts/generate-apple-web-sing-box-config.mjs`：从加密节点池生成 sing-box 配置，环境优先级为外部进程环境变量 > `.env.production` > `.env`；只写入状态为 `available` 的节点，优先选择声明国家的默认节点，并为 VLESS Reality 补齐 sing-box 要求的 uTLS 和 gRPC `service_name`；不打印节点密钥，输出配置文件会收紧为 `0600`。生成后必须使用部署版本的 `sing-box check -c` 验证，文件存在本身不算出口可用。
- `scripts/apple-web-worker-runtime-check.mjs`：验证 Playwright Chromium 和出口 IP 检测 runtime

## 3. 服务器准备

要求：

- Linux 服务器
- Docker Engine
- Docker Compose
- 域名解析到服务器
- HTTPS 证书，建议使用 Let’s Encrypt

首次部署前优先生成生产环境变量骨架：

```bash
npm run prod:env:init
```

如需直接指定生产域名，可使用：

```bash
npm run prod:env:init -- --app-url=https://admin.company.com --cors-origin=https://admin.company.com
```

脚本会生成 JWT、字段加密和 MinIO 等强随机密钥，并写入本地 `.env.production`，不会在终端打印密钥。Supabase 数据库密码由 Supabase 管理，脚本不会另行生成。然后修改 `.env.production`：

- `APP_PUBLIC_URL`
- `CORS_ORIGIN`
- `DATABASE_URL`：必须指向当前独立 Supabase 项目并包含 `sslmode=require`
- 按需调整 `ADMIN_HTTP_PORT`
- 记录并妥善保管 Supabase 数据库密码、`JWT_SECRET`、`FIELD_ENCRYPTION_KEY`、`HASH_SECRET`、`MINIO_ROOT_PASSWORD`、`MINIO_SECRET_KEY`
- 首次初始化后删除或轮换 `SEED_ADMIN_PASSWORD`

如果 `.env.production` 已经存在，只需要替换真实域名，不要重新生成密钥。先 dry-run 检查：

```bash
npm run prod:env:set-domain -- --dry-run --app-url=https://admin.company.com
```

确认无误后执行：

```bash
npm run prod:env:set-domain -- --app-url=https://admin.company.com
```

该脚本只更新 `APP_PUBLIC_URL` 和 `CORS_ORIGIN`，不会打印或改动数据库、JWT、加密、MinIO 等生产密钥。

如果 `.env.production` 缺少 `FIRST_RELEASE_MODE`，且第一版仍按半自动可运营策略上线，先 dry-run 检查：

```bash
npm run prod:env:set-mode -- --dry-run --mode=semi_auto
```

确认无误后执行：

```bash
npm run prod:env:set-mode -- --mode=semi_auto
```

该脚本只更新 `FIRST_RELEASE_MODE`，不会打印或改动数据库、JWT、加密、MinIO 等生产密钥。

如果必须手动创建，也可以复制模板：

```bash
cp .env.production.example .env.production
```

生产环境禁止使用 `replace_with_*` 或 `change_me*` 占位值。

填写完成后先检查生产环境变量：

```bash
npm run prod:env:check
```

开发或上线前可随时查看当前缺口：

```bash
npm run launch:status
```

该命令不会修改数据库、发送通知或启动服务，只读取任务清单、生产环境变量校验结果和 Git 状态。

## 4. 配置校验

用示例配置检查 Compose 结构：

```bash
npm run prod:config:example
```

用真实生产配置检查：

```bash
npm run prod:config
```

## 5. Docker Compose 构建和启动参考

当前公网 API 使用 PM2。以下 Docker Compose 命令用于容器化部署参考、镜像构建验收或未来切换容器入口时使用；不要用它们替代当前 PM2 线上 API 发布。

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml build
docker compose --env-file .env.production -f docker-compose.prod.yml up -d
```

应用数据库迁移：

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm api \
  npm run prisma:migrate:deploy --workspace @apple-business/api
```

首次初始化权限和管理员：

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm api \
  npm run prisma:seed --workspace @apple-business/api
```

初始化完成后，建议删除或轮换 `.env.production` 中的 `SEED_ADMIN_PASSWORD`。

## 6. 健康检查

容器内：

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml ps
```

服务器本机：

```bash
BASE_URL=http://localhost:8080 npm run prod:smoke
```

域名接入 HTTPS 后：

```bash
BASE_URL=https://example.com npm run prod:smoke
```

烟测会检查：

- Admin 首页
- `/api/health/live`
- `/api/health/ready`

## 6.1 Apple 官网检查 Worker

Apple 官网检查 Worker 默认启用。上线前必须完成：

- 后台“运维监控 -> Apple 节点”已保存并同步节点订阅。
- 已重置任何暴露过的节点订阅 token。
- `.runtime/apple-web-sing-box.json` 已由 `npm run apple-web:sing-box-config` 生成，并确认文件权限为 `0600`。
- Playwright runtime 可用，可先运行 `npm run apple-web:runtime-check`；该脚本会按 `inherited process env > .env.production > .env` 加载有效配置，并在结果里展示脱敏的 env 加载摘要。
- 使用独立 `apple-web-worker` 容器时，Apple 官网运行时严格预检必须在专用 Worker 容器内执行，例如 `docker compose --env-file .env.production -f docker-compose.prod.yml -f docker-compose.apple-worker.yml exec apple-web-worker npm run apple-web:runtime-check -- --strict --apple-login-page`；普通 API 容器会显示当前进程不消费官网检查任务，不能作为专用 Worker 运行时证据。
- `APPLE_WEB_CHECK_SESSION_DIR` 指向 Worker 可写的持久化目录，用于验证码或设备确认后的 Apple 官网会话接力。
- 使用独立 `apple-web-worker` 容器时，必须保留 `docker-compose.apple-worker.yml` 中的 `api_runtime:/app/.runtime` 挂载；否则容器重建后 Playwright 会话会丢失，验证码/设备确认不能稳定续跑。
- 确认只有一个普通 API 实例或一个独立 Worker 容器消费 `check_status` 队列；使用 `docker-compose.apple-worker.yml` 时，普通 API 会被覆盖为 `APPLE_WEB_CHECK_WORKER_ENABLED=false`、`APPLE_WEB_CHECK_PROCESS_ROLE=api`，并通过 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true` 声明由独立 Worker 消费任务。只有 `apple-web-worker` 容器会设置 `APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker` 并消费官网检查任务。overlay 中普通 API 也会带上 sing-box 地址以通过 `full_auto` 配置完整性校验，但不会消费官网检查任务；专用 Worker 容器会显式关闭 Apple 官方价格轮询，避免完整 API 进程里的其它后台任务和主 API 重复执行。
- `.env.production.example` 默认把 `APPLE_BALANCE_WORKER_COMMAND=node` / `APPLE_BALANCE_WORKER_ARGS=["scripts/apple-account-balance-worker.mjs"]` 指向内置余额 Worker 起点。部署后仍必须运行 `npm run apple-balance:contract-check -- --strict` 验证执行器命令、stdin/stdout 协议、成功余额字段和 `applePageEvidence` 官网页面证据；该命令按外部进程环境变量 > `.env.production` > `.env` 读取配置，避免本地 Worker 配置冒充生产合同检查。然后再在生产前用测试账号完成 Apple 官网余额页面联调；没有当前配置指纹下的官网余额成功证据时，余额核对仍不能算生产实时余额成功。
- `.env.production.example` 默认把 `APPLE_ACTION_WORKER_COMMAND=node` / `APPLE_ACTION_WORKER_ARGS=["scripts/apple-action-worker.mjs"]` 指向内置动作 Worker 起点。部署后仍必须运行 `npm run apple-action:contract-check -- --strict` 验证执行器命令和 stdin/stdout 协议；该命令按外部进程环境变量 > `.env.production` > `.env` 读取命令、参数、URL、selector、代理和动作配方，避免本地 Worker 配置冒充生产合同检查。`check_renewal` 可按续费页面断言验收；`topup`、`cancel_subscription`、`change_phone`、`change_security` 必须配置 Apple 官方动作配方、开启 `APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true`，并在本次任务 payload 带确认字段后才会真实点击页面。生产前仍要用一次性测试账号逐项验收；没有 5/5 当前配置指纹下的 Apple 官网页面成功证据时，不能宣称高风险动作自动化已完成。
- 如果 `.env.production` 切到 `FIRST_RELEASE_MODE=full_auto`，`npm run prod:env:check` 会在环境层先拦截缺失或冲突的 Apple 官网任务消费者声明：必须有 `APPLE_WEB_CHECK_WORKER_ENABLED=true` 或 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true`；如果同时声明专用 Worker 且当前进程要消费任务，则必须是 `APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker`。同时仍要求配置 `APPLE_WEB_CHECK_PROXY_SERVER` / `APPLE_WEB_CHECK_SING_BOX_API_URL`、`APPLE_WEB_CHECK_GATEWAY_REGIONS`、`APPLE_ACTION_WORKER_COMMAND` 和 `APPLE_BALANCE_WORKER_COMMAND`。这仍只证明配置存在，不能替代合同检查、Apple 官网真实测试账号联调和自动化证据门禁。
- 如果要对外宣称全自动生产可用，必须在生产或生产等效环境运行 `npm run automation:full-ready` 并通过；该命令会把运行时、合同检查和当前配置指纹下的真实成功证据一起作为硬门禁。若当前配置是 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true` 且当前进程不是 `APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker`，它会自动使用 `docker-compose.prod.yml` + `docker-compose.apple-worker.yml` 进入 `apple-web-worker` 容器执行 `npm run apple-web:runtime-check -- --strict --apple-login-page`，因此独立 Worker 和 sing-box stack 必须已经启动。

启动独立 Worker：

```bash
docker compose --env-file .env.production \
  -f docker-compose.prod.yml \
  -f docker-compose.apple-worker.yml \
  up -d sing-box apple-web-worker
```

查看 Worker 日志：

```bash
docker compose --env-file .env.production \
  -f docker-compose.prod.yml \
  -f docker-compose.apple-worker.yml \
  logs -f apple-web-worker
```

关闭 Worker：

```bash
docker compose --env-file .env.production \
  -f docker-compose.prod.yml \
  -f docker-compose.apple-worker.yml \
  stop apple-web-worker
```

## 7. HTTPS 反代

`admin` 容器默认暴露宿主机 `8080`。

服务器外层 Nginx 可参考：

```text
deploy/nginx/edge-ssl.example.conf
```

上线时把：

- `example.com`
- 证书路径
- 反代端口

替换成真实值。

## 8. 备份

`npm run backup:postgres` 当前保留给本地或自建 PostgreSQL 恢复演练，不得把它写成 Supabase
生产备份已经完成。Supabase 生产备份必须在 Supabase 平台核对当前套餐支持的备份/PITR，或使用
受控的直连 `pg_dump` 流程，并在独立恢复目标上验证。

本地兼容备份命令：

```bash
npm run backup:postgres
```

默认写入：

```text
backups/postgres/
```

备份文件权限会设置为 `600`。备份目录默认被 `.gitignore` 忽略。

默认保留策略：

- `BACKUP_RETENTION_DAYS=14`：删除超过 14 天的当前数据库备份。
- `BACKUP_RETENTION_COUNT=30`：当前数据库备份最多保留 30 份。
- 设置为 `0` 可关闭对应清理规则。
- 脚本只清理 `${POSTGRES_DB}-*.dump`，不会清理其他数据库或手工命名文件。

示例：

```bash
BACKUP_RETENTION_DAYS=30 BACKUP_RETENTION_COUNT=60 npm run backup:postgres
```

生产环境建议把 `npm run backup:postgres` 加入服务器 cron，并把备份文件同步到服务器外部的安全存储。

## 9. 恢复

恢复属于高风险操作，脚本默认拒绝执行。

```bash
CONFIRM_RESTORE=YES bash scripts/restore-postgres.sh backups/postgres/your-file.dump
```

上线前恢复演练请优先使用临时库校验脚本，不覆盖当前业务库：

```bash
npm run restore:verify -- backups/postgres/your-file.dump
```

恢复前必须确认：

- 已停止业务写入
- 已额外复制当前数据库备份
- 恢复文件来自可信来源
- 当前连接的是目标环境，不是误连生产或误连测试

## 10. 上线检查清单

上线前必须确认：

- `npm run launch:status` 已确认 Phase 16 剩余项只包含明确的人工/外部门禁
- `npm run acceptance:launch` 在本地或预发布等效环境通过，其中已包含 `npm run git:readiness`
- 预发布或生产等效环境必须使用 `REQUIRE_PROD_ENV=1 REQUIRE_MANUAL_GATES=1 npm run acceptance:launch`，确保 `.env.production`、`release:ready`、生产库证据、上线手工门禁和 Git 基线都被强制校验
- `npm run check` 通过
- `npm run acceptance:business` 在预发布或本地等效环境通过
- `npm run acceptance:security` 在预发布或本地等效环境通过
- `npm run backup:postgres` 已生成可用备份
- `npm run restore:verify -- backups/postgres/your-file.dump` 已完成临时库恢复演练
- 已确认 `BACKUP_RETENTION_DAYS`、`BACKUP_RETENTION_COUNT`、`DOCKER_LOG_MAX_SIZE`、`DOCKER_LOG_MAX_FILE` 符合服务器磁盘容量
- `npm run prod:env:check` 通过
- `npm run doctor` 在部署机或等效环境通过
- `npm run prod:config` 通过
- `docs/ROADMAP_TO_LAUNCH.md` 中 P0 上线阻塞项已处理或已明确延期原因
- `prisma migrate status` 显示数据库最新
- 已执行一次数据库备份
- 管理员账号可登录
- 权限、角色、审计日志可用
- `/api/health/live` 和 `/api/health/ready` 正常
- 附件上传和下载正常
- 通知中心默认规则存在
- 平台接口状态页能打开
- 维护模式未误开启
- `.env.production` 不包含占位密钥

## 11. 日志、备份和磁盘策略

第一版生产默认策略：

- Docker 容器日志使用 `json-file` 轮转，默认 `DOCKER_LOG_MAX_SIZE=20m`、`DOCKER_LOG_MAX_FILE=10`。
- PostgreSQL 备份默认保留 14 天且最多 30 份，可通过 `.env.production` 调整。
- 运维监控通过 `/api/ops/disk-space` 和健康快照记录磁盘使用率；80% 进入 warning，90% 进入 critical。
- 健康快照发现磁盘 critical 会触发通知事件 `ops.disk.low`，通知渠道取决于通知中心规则配置。
- 正式上线后应在服务器层额外配置日志采集或远程备份，避免单机磁盘故障导致日志和备份同时丢失。

## 12. 回滚

第一版回滚策略：

1. 保留上一个稳定镜像或代码版本。
2. 上线前备份数据库。
3. 如果新版本启动失败，回退镜像或代码后重新 `up -d`。
4. 如果 migration 已改变数据库结构，先评估是否需要恢复备份，不要直接手工改生产库。

## 13. 后续增强

- API 镜像瘦身，拆分 migration runner
- Admin 静态资源 CDN
- 自动 HTTPS 证书续期
- 自动化备份上传到对象存储
- 数据恢复审批和执行器
- 蓝绿发布或灰度发布
- 接入真实 Apple ID 自动化 Worker
