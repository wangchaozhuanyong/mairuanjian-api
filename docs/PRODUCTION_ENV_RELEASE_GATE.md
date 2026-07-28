# 生产环境变量上线门禁操作手册

本文档用于完成首版上线前的 `prod_env` 门禁。它只说明生产环境变量的安全配置、审查、验收和证据记录流程，不保存任何真实密钥。

## 1. 门禁目标

`prod_env` 只有同时满足以下条件，才允许标记通过：

- `.env.production` 存在。
- `APP_PUBLIC_URL` 使用真实 HTTPS 域名。
- `CORS_ORIGIN` 使用真实 HTTPS 来源，不能是本地或占位域名。
- 必填密钥存在，且不是 `replace_with`、`change_me`、`placeholder`、`your-domain`、示例域名或本机地址。
- `npm run prod:env:check` 通过。
- 使用 `npm run launch:checklist` 记录不含敏感信息的 `prod_env` 证据。

## 2. 安全原则

- 不要把 `.env.production` 提交到 Git。
- 不要在聊天、文档、截图、commit message 或清单证据中写真实密钥。
- 不要把生产数据库密码、JWT Secret、字段加密密钥、Hash Secret、MinIO 密钥发给不需要的人。
- 可以记录公开域名，例如 `APP_PUBLIC_URL=https://admin.company.com`。
- 密钥审查只看“是否设置、长度是否足够、是否仍是占位值”，不看明文。

## 3. 当前只读审查

运行：

```bash
npm run prod:env:review
```

该命令会输出：

- `prod:env:check` 是否通过。
- 公开值：`NODE_ENV`、`APP_PUBLIC_URL`、`CORS_ORIGIN`、`FIRST_RELEASE_MODE`、数据库名、用户名、MinIO bucket 等。
- 密钥状态：只显示 `ok`、`missing`、`needs-rotation`、长度，不显示真实值。
- 下一步建议。

当前常见未完成状态：

```text
APP_PUBLIC_URL: needs-real-value | https://example.com
CORS_ORIGIN: needs-real-value | https://example.com
```

这表示还没有填真实生产域名。

## 4. 设置真实域名

先 dry-run：

```bash
npm run prod:env:set-domain -- \
  --dry-run \
  --app-url=https://admin.company.com
```

如果后台和 API 使用不同来源，显式传入 CORS：

```bash
npm run prod:env:set-domain -- \
  --dry-run \
  --app-url=https://admin.company.com \
  --cors-origin=https://admin.company.com,https://api.company.com
```

确认无误后写入：

```bash
npm run prod:env:set-domain -- \
  --app-url=https://admin.company.com
```

要求：

- 必须是 `https://`。
- 不允许使用 `localhost`、`127.0.0.1`、`0.0.0.0`、`::1`、`example.com`、`example.net`、`example.org`、`.test`、`.invalid`、`placeholder` 或 `your-domain`。
- 脚本只会更新 `APP_PUBLIC_URL` 和 `CORS_ORIGIN`，不会打印或重置密钥。

## 5. 校验生产 env

写入真实域名后运行：

```bash
npm run prod:env:review
npm run prod:env:check
```

必须确认：

- `Validation: passed`。
- `APP_PUBLIC_URL: ok`。
- `CORS_ORIGIN: ok`。
- 核心密钥为 `ok`。
- 没有 `missing`、`needs-real-value`、`needs-rotation`。

如果 `FIRST_RELEASE_MODE` 缺失，建议补为：

```bash
npm run prod:env:set-mode -- --dry-run --mode=semi_auto
npm run prod:env:set-mode -- --mode=semi_auto
```

该值不是密钥，但应和 `docs/LAUNCH_STRATEGY.md` 保持一致。

## 6. 记录上线证据

生产 env 校验通过后，记录上线检查清单：

```bash
npm run launch:checklist -- \
  --id=prod_env \
  --status=passed \
  --evidence="npm run prod:env:check passed; APP_PUBLIC_URL=https://admin.company.com"
```

要求：

- `prod_env` 当前必须能通过 `npm run prod:env:check`，否则脚本会拒绝写入 `passed`。
- 证据里不包含任何密钥。
- 可以记录公开域名，例如 `APP_PUBLIC_URL=https://admin.company.com`。

再次复核：

```bash
npm run launch:gates
npm run release:review
```

要求：

- `prod_env` 显示 `passed`。
- `release:review` 仍然能看到生产 env 审查摘要。

## 7. 最终严格上线验收

`telegram_test`、`prod_env`、`git_baseline` 三个手工门禁都记录为 `passed` 后，在预发布或生产等效环境运行：

```bash
npm run release:ready
REQUIRE_PROD_ENV=1 REQUIRE_MANUAL_GATES=1 npm run acceptance:launch
```

要求：

- `release:ready` 通过。
- 如果 `release:ready` 通过但带有自动化证据 warning，只表示 `semi_auto` 首版发布门禁通过，不代表 Apple / 平台 full automation production-ready。
- 要把全自动作为发布承诺，必须额外运行 `npm run automation:full-ready` 并通过；该入口会按外部进程环境变量 > `PROD_ENV_FILE` 指定文件或 `.env.production` > `.env` 的有效环境执行生产 env 校验、生产库 DNS/TCP/Prisma 只读诊断，并执行底层 `npm run automation:evidence-status:strict`。底层证据门禁会同时核对 Apple 官网状态、Apple 动作 Worker、Apple 余额 Worker、平台 OAuth refresh、平台业务 API 和历史 `normal` Apple ID 官网证据；`automation:full-ready` 还会单独运行 Apple 官网运行时预检、Apple 动作/余额 Worker 合同检查和历史 normal 审计。专用 Apple Worker 模式下，该入口会进入 `apple-web-worker` 容器执行 Apple 官网运行时预检，不能用普通 API 进程的预检结果替代。
- `npm run prod:env:set-mode -- --mode=full_auto` 会先用候选 `.env.production` 跑生产 env 校验，再把同一候选 env 传给 `automation:full-ready -- --json` 跑完整全自动门禁；缺少 Apple 出口、显式关闭动作/余额 Worker、生产库不可读、Apple 出口不合格、真实 smoke 输入仍是占位、生产证据缺失或历史 `normal` 审计失败时都会拒绝写入。`.env.production.example` 和后端运行时已默认接入内置保守 Action/Balance Worker 起点，但这只解决执行器命令存在，不等于全自动验收通过。
- 当 `.env.production` 设置 `FIRST_RELEASE_MODE=full_auto` 时，`npm run prod:env:check` 会先要求 Apple 官网 Worker 基础配置存在：`APPLE_WEB_CHECK_WORKER_ENABLED=true` 或 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true`、`APPLE_WEB_CHECK_PROXY_SERVER` 或 `APPLE_WEB_CHECK_SING_BOX_API_URL`、`APPLE_WEB_CHECK_GATEWAY_REGIONS`，并要求 `APPLE_ACTION_WORKER_DISABLED` / `APPLE_BALANCE_WORKER_DISABLED` 没有显式设为 `true`。V2 自动充值和开通还必须显式配置正数 `ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE`、`ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT`；缺失、格式错误或任务金额超限都会转人工。Apple 状态、动作、余额和礼品卡相关页面 URL 也必须是 `https://*.apple.com` 官方页面，不能把示例域名、中转页或 HTTP 页面带进生产验收。若配置 `FULL_AUTOMATION_SMOKE_INPUT_DIR`，它必须是应用仓库外的绝对安全目录，不能把仓库 `tmp`、相对路径、`/tmp` 或 `/var/tmp` 当成生产 smoke 输入目录。这些只证明生产配置具备全自动前置项，不证明官网登录、动作执行、余额查询或平台业务 API 已真实联调成功。
- 生产 env 强制门禁通过。
- 手工门禁 strict 通过。
- 业务闭环、安全回归、备份恢复和 Git 安全检查都通过。

### 7.1 全自动缺口修复顺序

如果 `npm run automation:full-ready` 未通过，按下面顺序处理，不要直接跳到 `full_auto`：

1. 先在能访问生产库的服务器或 CI 上运行 `npm run prod:db:diagnose`、`npm run release:blockers`、`npm run automation:evidence-status:strict` 和 `npm run apple:normal-evidence-audit -- --env-file=.env.production --strict`，确认不是本地 DNS、网络或数据库连接问题导致生产证据不可读。
2. 准备真实 smoke 输入时可以先运行 `npm run automation:smoke-inputs:init`，它只会把 `scripts/fixtures/*smoke.example.json` 复制成 `/secure/*.json` 占位模板、设置目录/文件权限，并且默认不覆盖已有真实输入；如果当前宿主机不能创建 `/secure`，使用 `npm run automation:smoke-inputs:init -- --dir /path/to/secure-smoke-inputs`，或设置 `FULL_AUTOMATION_SMOKE_INPUT_DIR=/path/to/secure-smoke-inputs` 后让 init、plan、check、`automation:full-ready` 和 7 个真实 smoke 命令使用同一安全目录。生产环境里的 `FULL_AUTOMATION_SMOKE_INPUT_DIR` 必须是应用仓库外的绝对安全目录，不允许使用相对路径、仓库 `tmp`、`/tmp` 或 `/var/tmp`。生成后运行 `npm run automation:smoke-inputs:plan -- --dir /path/to/secure-smoke-inputs` 或带同一 `FULL_AUTOMATION_SMOKE_INPUT_DIR` 查看脱敏待填字段清单；该清单只输出 JSON 路径，不打印 Apple ID、密码、Token 或订单内容。按清单手工填入一次性 Apple 测试账号、后台管理员 Token、平台凭据、幂等键和安全测试订单后，再运行 `npm run automation:smoke-inputs-check`。该检查只读校验 smoke 输入是否存在、是否仍含 `replace_with_*` / 示例域名等占位值、Apple 动作是否 5/5 覆盖并开启 `requireFullCoverage=true`、破坏性动作是否具备配方和确认字段、平台业务 API 是否覆盖 `order_sync`、`delivery_push`、`refund_query`。真实 smoke 命令的输入优先级是显式 `--input`、单项 `*_SMOKE_INPUT` 环境变量、最后 `FULL_AUTOMATION_SMOKE_INPUT_DIR` 下的默认文件名；统一目录只保存路径配置，真实账号、密码、Token 和订单 payload 仍只存在未跟踪 JSON 文件里；init、plan 和 check 都不会登录 Apple、不会请求平台 API、不会写数据库；check 通过后仍必须继续执行下面的真实 smoke 和生产库证据门禁。
3. 修 Apple 官网 Worker 运行环境：确认只有一个任务消费者，配置 Playwright runtime、`APPLE_WEB_CHECK_PROXY_SERVER` 或 `APPLE_WEB_CHECK_SING_BOX_API_URL`，并声明 `APPLE_WEB_CHECK_GATEWAY_REGIONS`。生产模板默认 `APPLE_WEB_CHECK_GATEWAY_REGIONS=US` 只是 Apple 美国官网的出口国家声明，不代表代理、sing-box sidecar 或生产出口已经可用。随后运行 `npm run apple-web:runtime-check -- --strict --apple-login-page`；该脚本会按 `inherited process env > .env.production > .env` 读取有效配置。运行时预检通过后，复制 `scripts/fixtures/apple-status-smoke.example.json` 到 `/secure/apple-status-smoke.json`，填入一次性测试 Apple ID 和 `expectedResultStatus`，运行 `npm run apple-status:real-smoke -- --input /secure/apple-status-smoke.json`；有效测试号应预期 `normal`，故意错密码场景可预期 `password_error`，用来证明乱填不会被判正常。随后复制 `scripts/fixtures/apple-status-task-smoke.example.json` 到 `/secure/apple-status-task-smoke.json`，填入后台 API、管理员 Token 和已有一次性测试 Apple 账号记录 ID，运行 `npm run apple-status:task-smoke -- --input /secure/apple-status-task-smoke.json`，证明后台队列、Worker 消费和数据库 `applePageEvidence` 回写路径也通过。
4. 验 Apple 动作执行器：默认内置 `scripts/apple-action-worker.mjs` 是可配置 Playwright 起点，先通过 `npm run apple-action:contract-check -- --strict`，再复制 `scripts/fixtures/apple-action-task-smoke.example.json` 到 `/secure/apple-action-task-smoke.json`，填入后台 API、管理员 Token、已有一次性测试 Apple 账号记录 ID、`taskTypes` 和安全 `inputPayloads`，运行 `npm run apple-action:task-smoke -- --input /secure/apple-action-task-smoke.json`。默认模板只跑 `check_renewal`；如要验 `topup`、`cancel_subscription`、`change_phone`、`change_security`，必须先配置对应 `APPLE_ACTION_WORKER_*_RECIPE_JSON`，开启 `APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true`，并在任务 payload 里带 `confirmTopupAutomation`、`confirmCancelSubscriptionAutomation`、`confirmChangePhoneAutomation` 或 `confirmChangeSecurityAutomation` 等确认字段。必须使用可销毁测试账号并显式设置 `allowDestructiveActions=true`。脚本会输出本次覆盖了几类动作；关闭 T1702 / full automation 动作缺口时，输入必须覆盖 5 类动作并设置 `requireFullCoverage=true`。只有 5 类动作都跑出当前配置指纹下的真实 Apple 页面成功证据，才能把动作 Worker 视为 full automation 可用。Excel V2 的充值、开通、取消三类动作还要单独复制 `scripts/fixtures/v2803-production-automation-smoke.example.json` 到仓库外 `0600` 文件，配置 V2 两个金额上限后运行 `npm run acceptance:v2-stage2803:production -- --input /secure/v2803-production-automation-smoke.json --json`；该命令会真实改变 Apple 账号和本地业务数据，只有当前指纹下三类官网动作、本地结算和最终 `3/3` 门禁全部通过才关闭 V2803，`--self-test` 不算生产证据。
5. 验 Apple 余额执行器：默认内置 `scripts/apple-account-balance-worker.mjs` 只作为起点，先通过 `npm run apple-balance:contract-check -- --strict`，再复制 `scripts/fixtures/apple-balance-task-smoke.example.json` 到 `/secure/apple-balance-task-smoke.json`，填入后台 API、管理员 Token、已有一次性测试 Apple 账号记录 ID 和可选 `expectedBalance` / `expectedCurrency`，运行 `npm run apple-balance:task-smoke -- --input /secure/apple-balance-task-smoke.json`，证明后台队列、Apple Balance Worker 和数据库 `applePageEvidence` / 实时余额回写路径通过；只跑合同检查或系统余额快照不能当作 Apple 官网余额页面已联调。
6. 逐平台完成 OAuth refresh 和业务 API 联调：先复制 `scripts/fixtures/platform-oauth-refresh-smoke.example.json` 到 `/secure/platform-oauth-refresh-smoke.json`，填入后台 API 地址、管理员 Bearer Token、平台和 refresh token 预期，运行 `npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json`，证明后台刷新接口、真实 token endpoint、加密 token 保存和 `oauth_token_refresh` 日志链路通过。再复制 `scripts/fixtures/platform-business-api-smoke.example.json` 到 `/secure/platform-business-api-smoke.json`，填入后台 API 地址、管理员 Bearer Token、平台、`operations` 批量操作或 `discoverOperations=true`、幂等键和安全测试订单 payload，运行 `npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json`；`requiredOperations` 或 `PLATFORM_BUSINESS_API_SMOKE_REQUIRED_OPERATIONS` 必须覆盖订单同步、外部发货、退款查询等当前承诺的业务操作，示例默认要求 `order_sync`、`delivery_push`、`refund_query`。单操作 smoke 只用于局部排查，关闭 T1706 或切 full_auto 时必须设置 `requireFullCoverage=true` 或 `PLATFORM_BUSINESS_API_SMOKE_REQUIRE_FULL_COVERAGE=true`；如果未显式填写 `requiredOperations`，脚本会默认按 `order_sync`、`delivery_push`、`refund_query` 做全覆盖检查；如果显式缩小 `requiredOperations`，还必须设置 `allowRequiredOperationOverride=true` 或 `PLATFORM_BUSINESS_API_SMOKE_ALLOW_REQUIRED_OPERATION_OVERRIDE=true`，并确认生产 `automation:evidence-status:strict` 使用相同 required-operation override。`discoverOperations=true` 会按当前后台授权配置自动读取待验证的业务 API 操作，减少手工漏测；如果当前平台配置里缺少必需操作，smoke 会在请求后台前失败。订单同步、外部发货、退款查询等每个操作都必须有当前配置指纹下的真实 2xx HTTP 成功日志，且包含 `requestCount>0`、`externalRequestSent=true`、`operationConfigFingerprint` 和成功回执证据。两个 smoke 都会写平台同步日志和审计日志，可能刷新平台 Token；业务 API smoke 会真实调用外部平台业务 API。任意操作失败都会整体失败，只能使用沙箱或一次性测试订单。
7. 处理历史 `normal` Apple ID：缺 Apple 官网页面证据的账号要重新官网检测、人工官网证据回写，或保守降级为 `unknown` / `need_verify`。
8. 上面全部通过后，才运行 `npm run prod:env:set-mode -- --mode=full_auto`，最后重新运行 `npm run automation:full-ready`；只有该命令整体通过，才允许宣称 Apple / 平台 full automation production-ready。

## 8. 常见失败和处理

| 现象                                             | 处理方式                                       |
| ------------------------------------------------ | ---------------------------------------------- |
| `APP_PUBLIC_URL contains placeholder`            | 使用 `prod:env:set-domain` 写入真实 HTTPS 域名 |
| `CORS_ORIGIN contains placeholder`               | 使用真实后台/API 来源替换                      |
| `must use https:// in production`                | 不允许用 HTTP，上线前配置 HTTPS                |
| `JWT_SECRET contains placeholder`                | 使用 `prod:env:init` 生成强随机值或手工轮换    |
| `FIELD_ENCRYPTION_KEY must be at least 32`       | 使用 32 字节以上随机值                         |
| `SEED_ADMIN_PASSWORD contains placeholder`       | 首次初始化后移除或轮换                         |
| `prod:env:review` 显示 `FIRST_RELEASE_MODE` 缺失 | 补充 `FIRST_RELEASE_MODE=semi_auto`            |

## 9. 不允许的做法

- 不允许为了通过门禁删除 `.env.production` 校验项。
- 不允许把本地域名当生产域名。
- 不允许把 `example.net`、`example.org`、`.test`、`.invalid`、`0.0.0.0`、`::1` 或 `your-domain` 这类占位/本机值当作生产配置。
- 不允许在 `npm run prod:env:check` 未通过时标记 `prod_env=passed`。
- 不允许把 `.env.production` 内容复制进文档或 Git。
- 不允许在生产环境继续使用模板中的 `replace_with_*` 值。
