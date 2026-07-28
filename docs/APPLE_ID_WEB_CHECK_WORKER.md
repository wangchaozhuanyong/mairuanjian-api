# Apple ID 官网状态检查 Worker 方案

## 目标

后台勾选多个 Apple ID 后，一键生成 Apple 官网状态检查任务。第一版 Worker 使用 Playwright 控制独立浏览器访问 Apple 官方页面，检查账号是否正常、是否需要验证、是否冻结、是否密码错误或进入风控。

本方案只服务 Apple ID 业务区，不和兑换码库存、兑换码订单、发货模板混用。

## 技术路线

第一阶段已经落地任务底座：

- 前端在 Apple ID 自动化任务页提供“批量检查状态”入口。
- 后端 `POST /api/apple/automation-tasks/batch-status-check` 批量生成 `check_status` 任务。
- 每条任务写入加密输入参数、执行计划、任务日志和操作审计。
- 任务结果统一回写到自动化任务中心，后续可同步更新 Apple ID 状态检测记录。

第二阶段已接入默认开启的第一版真实 Worker：

- `AppleWebCheckWorker` 按固定间隔消费 `automation_tasks` 中的 `check_status` 队列任务。
- 生产建议单独跑一个 Worker API 实例，或只保留一个普通 API 实例消费 `check_status` 队列；如需关闭某个实例，显式设置 `APPLE_WEB_CHECK_WORKER_ENABLED=false`。
- 使用 Playwright 启动独立浏览器上下文。
- 按任务执行计划设置出口 IP、语言、时区和 Apple 官网入口。
- 调用 sing-box Clash API 切换节点，并在访问 Apple 前先做出口 IP 国家检测。
- 能自动判断结果时直接回写任务。
- 遇到 2FA、短信验证码、设备验证码、人工确认或页面无法稳定判断时，任务转为 `waiting_manual_verify`。
- 操作员提交验证码、设备确认或人工说明后，系统只把一次性加密输入写入任务并重新入队等待 Worker 续跑；完成前不代表官网动作成功。

验证码接力只用于延续同一 Apple 官网会话，不绕过 Apple 安全验证。人工输入默认 5 分钟过期，Worker 消费后必须清除明文值，只保留输入类型、长度、提交和消费时间等脱敏元数据。

## 账号地区和出口 IP 规则

系统必须区分两个概念：

- `accountRegion`：Apple ID 在系统里标记的账号或业务地区。
- `exitCountry`：Worker 实际访问 Apple 官网时使用的出口 IP 国家。

如果一个 Apple ID 在马来西亚业务环境使用，但长期通过美国 IP 登录，那么批量检查时应选择 `exitCountry=US`。Apple 更关心近期稳定登录环境，不能简单把账号地区和出口 IP 国家强行绑定。

前置门禁检查的是 `exitCountry` 是否有可用出口网关：

- `exitCountry=US` 时必须配置美国出口 IP。
- `exitCountry=MY` 时必须配置马来西亚出口 IP。
- `exitCountry=CN` 时必须配置中国出口 IP。
- 未配置对应出口 IP 时，不允许强行自动登录，任务直接进入人工验证。
- 账号地区和出口 IP 国家不一致时，会在执行计划里记录 `regionMatched=false`，用于审计和风控判断。

当前通过后台节点池优先判断出口国家是否可用：

- 运维监控新增“Apple 节点”页。
- 后台可保存节点订阅 URL，订阅 URL 使用字段加密服务保存到 `system_parameters`。
- 节点订阅状态会保存最近同步状态和失败原因；同步失败后刷新页面仍能看到脱敏订阅、保存时间和失败摘要。
- 同步订阅后，系统只展示节点名称、国家、协议、状态、延迟和失败原因。
- 原始节点配置会加密保存，接口、审计日志和平台同步日志不返回订阅 URL、节点密码或 token。
- 批量检查任务选择 `gatewayRegion=US` 时，只会从同步出的美国节点里选择候选节点。
- 同国家下没有可用或未知节点时，才退回环境变量兜底；兜底也没有时，任务转人工验证。

环境变量只作为临时兜底：

```env
APPLE_WEB_CHECK_GATEWAY_REGIONS=US,MY,CN
APPLE_WEB_CHECK_ADAPTER_VERSION=apple-web-v1
APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=false
APPLE_WEB_CHECK_PROCESS_ROLE=api
APPLE_WEB_CHECK_WORKER_ENABLED=true
APPLE_WEB_CHECK_WORKER_INTERVAL_MS=60000
APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP=true
APPLE_WEB_CHECK_WORKER_MAX_BATCH=3
APPLE_WEB_CHECK_TIMEOUT_MS=45000
APPLE_WEB_CHECK_HEADLESS=true
APPLE_WEB_CHECK_SESSION_DIR=.runtime/apple-web-sessions
APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS=300000
APPLE_WEB_CHECK_PROXY_SERVER=socks5://127.0.0.1:2080
APPLE_WEB_CHECK_SING_BOX_API_URL=http://127.0.0.1:9090
APPLE_WEB_CHECK_SING_BOX_SELECTOR=apple-web
APPLE_WEB_CHECK_SING_BOX_API_SECRET=
APPLE_WEB_CHECK_IP_CHECK_URL=https://ipapi.co/json/
APPLE_WEB_CHECK_EXPECTED_COUNTRY=
APPLE_WEB_CHECK_STRICT=false
APPLE_WEB_CHECK_APPLE_LOGIN_PAGE_PROBE=false
APPLE_WEB_CHECK_SIGN_IN_URL=https://account.apple.com/sign-in
```

`APPLE_WEB_CHECK_GATEWAY_REGIONS` 只表示“这个国家的出口 IP 网关已由外部方式配置”。真实代理地址、用户名、密码、token 不能写进代码、文档或普通日志，应进入后台加密配置或生产密钥系统。

`APPLE_WEB_CHECK_SIGN_IN_URL` 必须指向 `https://*.apple.com` 官方登录页面。后端 Worker、`npm run apple-web:runtime-check -- --strict --apple-login-page` 和 `npm run apple-status:real-smoke` 都会拒绝示例域名、中转页、HTTP 页面或非 Apple 域名；入口 URL 错误时不会继续登录、分类状态或生成 Apple 官网 evidence。

## 节点 Sidecar 规则

系统不自研代理协议、节点连接、加密转发。推荐在 Worker 服务器部署 `sing-box` sidecar：

- API 后台负责保存订阅、同步节点、按国家给任务分配节点候选。
- `sing-box` 负责真实代理连接和出口 IP。
- 后台网站、API、数据库不走代理。
- Playwright Worker 执行 Apple 官网任务时，按执行计划里的 `gatewayNodeId` / `gatewayNodeCandidates` 选择代理。
- Worker 访问 Apple 前必须做出口 IP 检测，确认国家符合 `exitCountry`。
- 节点不可用时先换同国家下一个节点；同国家全部失败后任务转 `waiting_manual_verify`。
- 后端提供 `npm run apple-web:sing-box-config` 生成 sing-box 配置文件，默认写入 `.runtime/apple-web-sing-box.json`。
- 配置生成脚本按外部进程环境变量 > `.env.production` > `.env` 的优先级读取数据库和字段加密密钥，只从加密保存的 `apple_web_gateway_nodes` 读取节点，解密后写入本机受控配置文件并设置为 `0600`；控制台只输出节点数量和不支持数量，不输出节点密钥。
- 生成器只写入后台已经标记为 `available` 的节点；`unknown` 和 `unavailable` 节点不会进入生产 selector。默认节点优先使用 `APPLE_WEB_SING_BOX_DEFAULT_COUNTRY`，其次使用 `APPLE_WEB_CHECK_EXPECTED_COUNTRY` 或 `APPLE_WEB_CHECK_GATEWAY_REGIONS` 的第一个国家。
- VLESS Reality 节点会按 sing-box TLS 结构写入 Reality 和 uTLS 客户端参数；订阅节点使用 gRPC 时还会保留 `serviceName` 并映射为 `transport.service_name`。生成后必须使用当前生产版本的 sing-box 执行 `check -c`，不能只以“文件已生成”作为 sidecar 可用证据。

## 本地和服务器联调命令

本机先安装 Chromium runtime：

```bash
npm exec playwright -- install chromium
```

验证 Playwright 能启动、临时持久化会话目录可写，并完成出口 IP 检测：

```bash
npm run apple-web:runtime-check
```

该脚本会按 `inherited process env > .env.production > .env` 加载运行时配置，并在 JSON 结果里输出脱敏的 `envFiles` 加载摘要。生产联调前必须跑严格预检。该命令会使用 `launchPersistentContext` 创建临时浏览器资料目录，验证 `APPLE_WEB_CHECK_SESSION_DIR` 可写、代理/sidecar/出口国家配置、出口 IP 国家，并真实打开 Apple 登录页；它不会输入 Apple ID、密码、验证码，也不会绕过 Apple 安全验证。预检结果会输出当前 `workerConfigFingerprint`，该指纹应与后台 `GET /api/ops/apple-web-runtime` 显示的当前 Worker 配置指纹一致；后续生产联调成功任务也必须写入同一指纹才会点亮生产证据。

```bash
APPLE_WEB_CHECK_EXPECTED_COUNTRY=US \
npm run apple-web:runtime-check -- --strict --apple-login-page
```

使用独立 `apple-web-worker` 容器时，严格预检要在专用 Worker 容器内跑，不能在普通 API 容器内替代：

```bash
docker compose --env-file .env.production \
  -f docker-compose.prod.yml \
  -f docker-compose.apple-worker.yml \
  exec apple-web-worker npm run apple-web:runtime-check -- --strict --apple-login-page
```

如果当前进程设置了 `APPLE_WEB_CHECK_WORKER_ENABLED=false` 且 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true`，预检会提示当前进程不消费官网检查任务；这不是 Apple 官网 Worker 运行时证据，必须切到 `apple-web-worker` 容器执行。如果当前进程同时设置 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true` 和 `APPLE_WEB_CHECK_WORKER_ENABLED=true`，还必须设置 `APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker`；普通 API 或宿主机不能用这组配置冒充专用 Worker。

后台只读诊断入口：

- “运维/系统 -> 真实能力矩阵”会显示 Apple 运行时诊断。
- “运维监控 -> 资源状态”会显示 `Apple 官网 Worker 运行时`。
- `GET /api/ops/apple-web-runtime` 只展示 Worker 开关、Playwright/Chromium、代理或 sing-box、会话目录、节点数量、脱敏配置、当前 Worker 配置指纹 `workerConfigFingerprint` 和生产联调证据；不会触发 Apple 登录，也不会返回订阅 token、代理密码、sing-box API secret 或原始节点串。
- 生产联调证据只来自最近 `check_status` 成功任务里的 `resultPayload.source=apple_web_worker`、`workerStatus=success`、`workerConfigFingerprint` 匹配当前运行时配置，并带脱敏 `applePageEvidence`。如果没有真实 Worker 页面证据，后台会显示“生产联调待验收”，不能把 `APPLE_WEB_CHECK_WORKER_ENABLED=true` 当成已完成 Apple 登录联调；更换 adapterVersion、headless、超时、会话目录、代理、sing-box、出口检测 URL 或兜底国家后，旧运行时配置下的成功任务不会继续点亮当前生产证据。
- Worker 锁定任务后如果执行计划、Playwright、出口检测或 Apple 页面流程抛出非预期异常，任务会写入 `failed`、`errorCode=apple_web_worker_runtime_error`、当前 `workerConfigFingerprint` 和脱敏 `resultPayload.source=apple_web_worker`，不会长期停留在 `running`，也不会伪造成官网检测成功。

如果要带代理检测：

```bash
APPLE_WEB_CHECK_PROXY_SERVER=socks5://127.0.0.1:2080 \
APPLE_WEB_CHECK_EXPECTED_COUNTRY=US \
npm run apple-web:runtime-check
```

服务器上同步节点后生成 sing-box 配置：

```bash
APPLE_WEB_SING_BOX_LISTEN_HOST=0.0.0.0 \
APPLE_WEB_SING_BOX_CONTROLLER=0.0.0.0:9090 \
npm run apple-web:sing-box-config

docker run --rm \
  -v "$PWD/.runtime/apple-web-sing-box.json:/etc/sing-box/config.json:ro" \
  ghcr.io/sagernet/sing-box:latest \
  check -c /etc/sing-box/config.json
```

生产环境默认允许 Apple Worker 消费任务，但必须先确认节点订阅已同步、`.runtime/apple-web-sing-box.json` 已生成、Playwright runtime 可用，并且只有一个 Worker/API 实例消费 `check_status` 队列。使用独立 Worker 容器时，`docker-compose.apple-worker.yml` 会把普通 API 的 `APPLE_WEB_CHECK_WORKER_ENABLED` 覆盖为 `false`、`APPLE_WEB_CHECK_PROCESS_ROLE` 覆盖为 `api`，并设置 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true`；只有 `apple-web-worker` 容器会设置 `APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker` 并消费官网检查任务。专用 Worker 容器会显式关闭 Apple 官方价格轮询，避免完整 API 进程里的其它后台任务和主 API 重复执行：

```bash
docker compose --env-file .env.production \
  -f docker-compose.prod.yml \
  -f docker-compose.apple-worker.yml \
  up -d sing-box apple-web-worker
```

`docker-compose.apple-worker.yml` 会把 `api_runtime` 挂载到 `/app/.runtime`，确保 `APPLE_WEB_CHECK_SESSION_DIR` 下的 Playwright 持久化会话、验证码接力和设备确认状态不会因为 Worker 容器重建而丢失。不要把该目录改成容器内临时路径，否则只能完成一次性页面访问，不能稳定续跑 Apple 官网会话。

`apps/api/Dockerfile.worker` 使用 Debian slim 镜像并安装 Playwright Chromium；普通 API 镜像也使用 Debian slim，并安装 Playwright Chromium 与 Tesseract，供 Apple 礼品卡余额查询和图片 OCR 使用。

## 礼品卡余额查询执行器

Apple 礼品卡余额查询在“ID 自动化工作台 -> 礼品卡余额查询”里操作，不跳转到单独排队页：

- 操作员先保存 5 个以内长期登录查询账号，账号和密码加密写入 `system_parameters`。
- 上传礼品卡图片后，后端先从文件名/OCR 尝试识别礼品卡代码。
- OCR 默认启用；API Docker 镜像内置 Tesseract，非 Docker 部署需要确保 `APPLE_GIFT_CARD_OCR_TESSERACT_PATH` 指向可执行的 `tesseract`。
- 能识别到代码时，结果表只显示脱敏尾号；完整代码只保存加密值和 hash。
- 识别不到时，结果表提供“补录代码”按钮。
- 代码齐全后，后端会直接调用 `APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND` 指定的执行器；执行器通过 stdin 接收 JSON，通过 stdout 返回 `{ "rows": [...] }`。成功行必须包含非负余额和 `applePageEvidence`，证据要有 `https://*.apple.com` 官方页面 URL、页面标题或摘要、查询时间；缺余额或缺官网页面证据时，后端会把该行写为失败，不会把脚本返回的 `success` 当成真实查询成功。
- 批次只有全部行都真实成功时才显示完成；如果任一行失败且没有待人工/待执行项，批次状态会是 `failed`，后台提示查看失败行，不会把失败批次说成已完成。读取历史批次 JSON 时也会按行状态校正，旧的错误 `completed` 记录不会继续误导页面。
- 如果 OCR 失败，操作员在本页补录代码；补录后同样会继续执行当前批次。
- “重试当前批次”只用于执行器未配置、执行器失败或后续调整配置后的本页重试，不是单独队列入口。
- 内置执行器脚本为 `scripts/apple-gift-card-balance-query.mjs`，默认访问 Apple 官方礼品卡余额页面；`APPLE_GIFT_CARD_BALANCE_QUERY_URL` 必须是 `https://*.apple.com` 官方页面，误配到示例域名、中转页或 HTTP 页面会直接返回失败行。每个查询账号使用独立浏览器资料目录，登录态保存在 `APPLE_GIFT_CARD_BALANCE_QUERY_SESSION_DIR`。脚本成功解析余额时会返回脱敏页面证据，服务端会规范化 Apple URL 并去掉 query/hash。
- 同一个批次会按查询账号分组执行：同一个查询 ID 只打开一次浏览器资料目录，批次内复用登录态连续查多张礼品卡。
- 执行器会给每个查询账号的浏览器资料目录加锁；如果另一个批次正在使用同一个查询 ID，本批次会等待，超时后在结果行提示稍后重试。
- 遇到验证码、设备确认、CAPTCHA 或页面无法稳定识别时，行状态回到“需人工”，表格行显示“重试查询”；操作员完成 Apple 侧验证后在本页本行重试，不绕过 Apple 安全验证。

## ID 余额查询边界

“ID 自动化工作台 -> ID 余额核对”支持两种来源。后端运行时默认使用内置 `node scripts/apple-account-balance-worker.mjs` 余额 Worker，即使线上没有显式写 `APPLE_BALANCE_WORKER_COMMAND` 也会排队等待真实执行器回写；只有显式设置 `APPLE_BALANCE_WORKER_DISABLED=true` 时，才只保留系统内已有余额快照，`resultPayload.source` 为 `system_snapshot`，同时写入 `workerStatus=blocked_by_missing_worker` 和 `apple_balance_worker_required`，任务会进入待人工/待配置 Worker，不会标记为官网实时余额查询成功。余额 Worker 执行时会把 Apple ID、解密后的密码、账号地区、币种、系统余额快照、任务输入 payload 和当前执行器配置指纹 `workerConfigFingerprint` 通过 stdin 传给外部余额 Worker；只有 Worker 返回 `success`、`resultPayload.balance` 或 `resultPayload.realTimeBalance` 是非负 Decimal 字符串，并且 `resultPayload.applePageEvidence` 包含 `https://*.apple.com` 官方页面 URL、检测时间和页面摘要时，才写任务成功，来源为 `apple_balance_worker`。成功任务会额外写入 `resultPayload.workerConfigFingerprint`，后台生产余额证据只认同一指纹下的成功任务。人工回写 `check_balance` 成功也必须填写非负 `resultPayload.balance` 和 Apple 官方页面 `applePageEvidence`；缺余额或缺官网页面证据会被后端拒绝，不会把人工备注写成实时余额成功。

示例配置：

```env
APPLE_BALANCE_WORKER_DISABLED=false
APPLE_BALANCE_WORKER_COMMAND=node
APPLE_BALANCE_WORKER_ARGS=["scripts/apple-account-balance-worker.mjs"]
APPLE_BALANCE_WORKER_TIMEOUT_MS=180000
APPLE_BALANCE_WORKER_STRICT=false
APPLE_BALANCE_WORKER_SIGN_IN_URL=https://account.apple.com/sign-in
APPLE_BALANCE_WORKER_BALANCE_URL=https://account.apple.com/account/manage
APPLE_BALANCE_WORKER_SESSION_DIR=.runtime/apple-account-balance-sessions
APPLE_BALANCE_WORKER_HEADLESS=true
APPLE_BALANCE_WORKER_PROXY_SERVER=
APPLE_BALANCE_WORKER_BALANCE_SELECTOR=
```

仓库内置一个 Playwright 起点执行器：`scripts/apple-account-balance-worker.mjs`。启用示例：

```env
APPLE_BALANCE_WORKER_COMMAND=node
APPLE_BALANCE_WORKER_ARGS=["scripts/apple-account-balance-worker.mjs"]
```

`.env.example`、`.env.production.example` 和后端运行时现在默认已经使用上面的内置余额 Worker 起点。默认配置只表示执行器命令存在；它仍必须通过合同检查，并用真实测试 Apple ID 跑出当前配置指纹下的 Apple 官网余额页面证据后，才算生产余额证据。只有显式设置 `APPLE_BALANCE_WORKER_DISABLED=true` 才会关闭该默认入口。

该脚本会打开 Apple 官方登录页，使用持久化浏览器会话尝试登录，再访问 `APPLE_BALANCE_WORKER_BALANCE_URL` 读取余额。`APPLE_BALANCE_WORKER_SIGN_IN_URL` 和 `APPLE_BALANCE_WORKER_BALANCE_URL` 必须指向 `https://*.apple.com` 官方页面；误配到示例域名、中转页或非 HTTPS 页面时会直接返回 `failed`，不会继续生成 Apple 页面证据。只有稳定解析到余额并生成 `applePageEvidence` 时才返回 `success`；验证码、设备确认、CAPTCHA、页面结构变化或未解析到余额时返回 `manual_required`，不会把页面未识别伪造成余额查询成功。生产接入时应先按真实 Apple 账号所在地区确认 `APPLE_BALANCE_WORKER_BALANCE_URL` 和可选 `APPLE_BALANCE_WORKER_BALANCE_SELECTOR`，并配置 Apple 出口代理或继承 `APPLE_WEB_CHECK_PROXY_SERVER`。

外部余额 Worker stdout 示例：

```json
{
  "status": "success",
  "message": "Apple account balance loaded",
  "errorCode": null,
  "resultPayload": {
    "balance": "12.34",
    "currency": "USD",
    "applePageEvidence": {
      "pageUrl": "https://account.apple.com/billing",
      "pageTitle": "Apple Account Balance",
      "checkedAt": "2026-06-18T00:00:00.000Z",
      "pageSummary": "Account balance page loaded"
    }
  }
}
```

`status` 返回 `manual_required` 时任务转人工，返回 `failed`、命令超时、退出码非 0、stdout 不是 JSON、成功但缺少合法余额值或缺少 Apple 官方页面证据时都会写失败，不会伪造成官网余额查询成功。余额查询结果只作为核对结果展示，不会直接修改 Apple ID 系统余额；余额修正仍应走对账/余额修正流程，避免绕过成本和审计。

生产配置余额 Worker 后必须先跑合同检查。该检查按外部进程环境变量 > `.env.production` > `.env` 的优先级读取 `APPLE_BALANCE_WORKER_COMMAND`、参数和超时，避免本地 Worker 配置冒充生产合同检查。它只发送合成账号 `balance-contract-check@example.invalid` 和 `contractCheck=true`，用于证明命令能启动、stdin/stdout 协议正确、返回状态合法；如果返回 `success`，还会校验 `resultPayload.balance` 或 `resultPayload.realTimeBalance` 是非负 Decimal 字符串，并校验 `resultPayload.applePageEvidence` 是否包含 Apple 官方页面 URL、有效检测时间和页面摘要。该检查不会使用真实 Apple ID，也不代表 Apple 官网余额页面已经完成真实登录联调。

```bash
npm run apple-balance:contract-check -- --strict
```

如果只想验证仓库内置的动作 Worker 和余额 Worker 起点是否仍符合 stdin/stdout 合同，可以运行：

```bash
npm run apple-workers:built-in-contract-check
```

该命令会临时把 `APPLE_ACTION_WORKER_COMMAND` / `APPLE_BALANCE_WORKER_COMMAND` 指向仓库内置脚本并运行 strict 合同检查；它使用合成任务，不登录 Apple、不写数据库、不请求平台 API。通过只表示内置脚本协议可用且保持保守边界，不能代替真实测试账号联调和生产证据门禁。

如果已经准备好专用测试 Apple ID、Apple 出口节点和可丢弃的测试环境，可以运行真实 smoke。仓库提供了不含真实账号的模板 `scripts/fixtures/apple-worker-smoke.example.json`；先复制到不提交 Git 的安全路径，例如 `/secure/apple-worker-smoke.json`，再填入真实测试账号：

```json
{
  "checks": ["balance", "check_renewal"],
  "appleAccount": {
    "id": "smoke-us-1",
    "appleId": "test@example.com",
    "password": "replace_with_real_test_password",
    "region": "US",
    "currency": "USD",
    "currentBalance": "0",
    "status": "unknown"
  },
  "inputPayload": {
    "verificationCode": "",
    "expectedRenewalText": ""
  }
}
```

运行：

```bash
npm run apple-workers:real-smoke -- --input /secure/apple-worker-smoke.json
```

该命令会按外部进程环境变量 > `.env.production` > `.env` 的优先级加载 Apple Worker、出口、会话目录和超时配置，并真实调用当前有效的余额 Worker 和动作 Worker；如果未显式配置 `APPLE_BALANCE_WORKER_COMMAND` / `APPLE_ACTION_WORKER_COMMAND`，才回退到仓库内置余额 Worker 和 `check_renewal` Worker 起点。它不会写数据库、不会请求平台 API、不会发送通知。输出会脱敏 Apple ID、密码和验证码，但可能在 `.runtime` 下写入 Playwright 登录会话。默认只有所选检查返回 `success` 才通过，但这里的 `success` 必须同时通过结果证据校验：余额检查必须返回非负 Decimal 余额和 Apple 官方页面 `applePageEvidence`；`check_renewal` 必须返回 Apple 官方页面 `applePageEvidence`，且证据里的 `actionType` / `taskType` / `action` 必须匹配 `check_renewal`。遇到验证码、设备确认、页面未识别、未命中续费验收文本，或执行器返回缺官网证据的 `success`，都会返回失败码并显示原因。如只想验证人工验证分支可达，可临时加 `--allow-manual-required`，但该参数只允许 `manual_required` 分支通过，不会放过证据不合格的 `success`，也不能作为生产成功证据。

后台只读诊断入口：

- “运维/系统 -> 真实能力矩阵”会显示 `Apple 余额 Worker`。
- `GET /api/ops/apple-balance-runtime` 只展示余额 Worker 是否启用、是否使用内置默认命令、参数是否能解析、合同检查提示、当前执行器配置指纹、超时、strict 开关和生产余额证据；不会触发 Apple 登录，不会启动余额查询 Worker，不会解密 Apple ID 密码，也不会返回执行器参数中的敏感值。
- 生产余额证据只来自最近 `check_balance` 成功任务里的 `resultPayload.source=apple_balance_worker`、`workerStatus=success`、`workerConfigFingerprint` 匹配当前 `APPLE_BALANCE_WORKER_COMMAND/ARGS/TIMEOUT` 指纹，且 `resultPayload.balance` 或 `resultPayload.realTimeBalance` 必须是非负 Decimal 字符串，同时必须带脱敏 `applePageEvidence`。更换执行器命令、参数或超时后，旧执行器配置时代的成功任务不会继续点亮当前生产余额证据；没有这类真实 Worker 回写时，后台会显示“余额证据待验收”，不能把系统余额快照、无页面证据的 success、旧配置证据或合同检查通过当成 Apple 官网实时余额已完成。

## ID 状态检测边界

“ID 自动化工作台 -> ID 状态检测”必须以 Apple 官网登录结果为准。没有 Playwright Worker 的真实官网回写，或没有人工登录 Apple 官网后的明确回写时，不允许用系统当前账号状态生成 `normal` 检测结果。Worker 只有在确认进入 Apple Account 账号管理页后才能写入 `normal`；看到密码错误、账号锁定/停用、安全风险或验证码/设备确认时，必须分别写入 `password_error`、`locked`、`risk` 或 `need_verify`，并把 Apple 页面提示摘要回到任务结果。

Worker 回写的 `resultPayload.applePageEvidence` 会保存脱敏后的页面 URL、标题和页面提示摘要，供后台任务详情排查使用。该字段不保存原始 Apple ID、一次性验证码、长数字手机号、URL query/hash、密码或代理密钥；如页面结果无法稳定分类，任务仍转人工确认，不能用黑盒推断结果冒充官网检测成功。人工回写 `check_status` 结果时也必须提供 `applePageEvidence` 和检测时间，后端只接受 `https://*.apple.com` 官方页面 URL，否则不会创建状态检测记录或把账号标记为正常。独立的 `POST /api/apple/accounts/:accountId/status-checks` 手工状态检测入口同样要求提交 `https://*.apple.com` 官网页面 URL、检测时间和页面摘要；后端会把带 query/hash 的 URL 规范化后写入备注和审计日志，缺证据、HTTP Apple URL 或非 Apple URL 会直接拒绝。

生产配置状态 Worker 后应先跑真实状态 smoke。复制 `scripts/fixtures/apple-status-smoke.example.json` 到 `/secure/apple-status-smoke.json`，填入一次性测试 Apple ID、密码、出口国家和 `expectedResultStatus`，再运行：

```bash
npm run apple-status:real-smoke -- --input /secure/apple-status-smoke.json
```

该命令会真实打开 Apple 官方登录页并尝试登录，只要页面要求验证码、设备确认、CAPTCHA、密码错误、账号锁定或风控，就按页面提示分类并生成脱敏 `applePageEvidence`；它不会写数据库、不会请求平台 API、不会发送通知，但可能在 `.runtime` 下写入 Playwright 会话。默认 `expectedResultStatus=normal`，用于证明真实测试账号能进入 Apple Account 管理页；也可以把 `expectedResultStatus` 改成 `password_error`，配合故意错误密码验证“乱填账号不会被判正常”。该 smoke 通过后仍不能替代生产库证据，必须再创建正常 `check_status` 队列任务，让 Worker 回写 `source=apple_web_worker`、`workerStatus=success`、当前 `workerConfigFingerprint` 和 Apple 官方页面证据，然后用 `npm run automation:evidence-status:strict` 验证。

示例配置：

```env
APPLE_GIFT_CARD_OCR_ENABLED=true
APPLE_GIFT_CARD_OCR_TESSERACT_PATH=tesseract
APPLE_GIFT_CARD_OCR_LANG=eng
APPLE_GIFT_CARD_OCR_TIMEOUT_MS=15000
APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND=node
APPLE_GIFT_CARD_BALANCE_QUERY_ARGS=["scripts/apple-gift-card-balance-query.mjs"]
APPLE_GIFT_CARD_BALANCE_QUERY_TIMEOUT_MS=180000
APPLE_GIFT_CARD_BALANCE_QUERY_URL=https://secure.store.apple.com/shop/giftcard/balance
APPLE_GIFT_CARD_BALANCE_QUERY_HEADLESS=true
APPLE_GIFT_CARD_BALANCE_QUERY_PROXY_SERVER=
APPLE_GIFT_CARD_BALANCE_QUERY_SESSION_DIR=.runtime/apple-gift-card-balance-sessions
APPLE_GIFT_CARD_BALANCE_QUERY_CODE_SELECTOR=
APPLE_GIFT_CARD_BALANCE_QUERY_SUBMIT_SELECTOR=
```

轻量检查执行器协议：

```bash
printf '{"rows":[],"accounts":[]}' | node scripts/apple-gift-card-balance-query.mjs
```

该检查只验证脚本输入输出协议，不登录 Apple，也不启动浏览器。

## Worker 节点联调接口

Worker 使用这两个脱敏接口做节点联调：

```text
GET  /api/apple/automation-tasks/:id/web-check-gateways
POST /api/apple/automation-tasks/:id/web-check-gateway-attempt
```

- `GET /web-check-gateways` 返回任务期望出口国家、节点候选、节点当前状态和是否存在加密节点配置，不返回原始节点串。
- Worker 从候选节点中选择同国家节点，交给 sing-box / Playwright 上下文使用。
- Worker 访问 Apple 前先做出口 IP 国家检测。
- 检测通过后调用 `POST /web-check-gateway-attempt` 写入 `status=success`、`nodeId`、`exitCountry`、`latencyMs`。
- 检测失败或出口国家不匹配时调用同一接口写入 `status=failed` 或实际 `exitCountry`，系统会把节点标记为不可用；如果还有同国家候选节点，任务保持运行；如果同国家候选都失败，任务转人工验证。
- 该接口不保存出口 IP 原文，只保存是否提供 IP、检测国家、期望国家、节点 ID 和失败原因。

## 执行计划字段

批量创建任务时，系统会按账号地区和所选出口 IP 国家生成执行计划：

- `accountRegion`：账号标记地区。
- `exitCountry`：Worker 实际应使用的出口 IP 国家。
- `countryCode`：同 `exitCountry`，用于后续网关匹配。
- `locale`：浏览器语言。
- `timezone`：浏览器时区。
- `appleCountryUrl`：对应国家 Apple 官网入口。
- `appleAccountSignInUrl`：Apple Account 登录入口。
- `gatewayProfileCode`：后续 Worker 使用的出口网关配置编号。
- `gatewayNodeId`：后台节点池选中的第一候选节点 ID。
- `gatewayNodeName`：后台节点池选中的第一候选节点名称。
- `gatewayNodeCandidates`：同国家可尝试的节点候选列表，Worker 失败时按顺序切换。
- `regionMatched`：账号地区和出口 IP 国家是否一致。
- `manualChallengeMode`：固定为 `operator_prompt`，表示遇到验证码必须人工输入。
- `adapterVersion`：官网流程适配版本。

## 人工验证接力

不允许绕过 Apple 安全验证。Worker 发现以下情况时必须停下：

- 2FA 动态码。
- 短信验证码。
- 设备确认。
- CAPTCHA。
- Apple 要求重新验证手机号、密保或恢复邮箱。
- 页面结果无法稳定判断。

停下后任务状态变为 `need_review` 或 `waiting_manual_verify`，后台提示操作员输入验证码或补充人工结果。Worker 使用 `APPLE_WEB_CHECK_SESSION_DIR` 下的账号级持久化浏览器资料目录续跑同一 Apple 官网会话；人工输入值只允许短时加密暂存在任务输入 payload，默认 5 分钟后过期，Worker 消费一次后必须清掉明文值，只保留输入类型、长度、提交时间、消费时间等脱敏元数据。日志和审计只能记录“已提交人工输入”“人工输入已消费并清除明文值”这类脱敏事件，不能写入验证码、CAPTCHA、手机号或 Apple ID 原文。

## Apple ID 高风险动作执行器

充值、取消订阅、改手机号、改密保、检查续费属于高风险动作，不允许在没有真实执行器时伪造成功。系统提供可配置外部执行器桥接：

```env
APPLE_ACTION_WORKER_DISABLED=false
APPLE_ACTION_WORKER_COMMAND=node
APPLE_ACTION_WORKER_ARGS=["scripts/apple-action-worker.mjs"]
APPLE_ACTION_WORKER_TIMEOUT_MS=180000
APPLE_ACTION_WORKER_STRICT=false
APPLE_ACTION_WORKER_SIGN_IN_URL=https://account.apple.com/sign-in
APPLE_ACTION_WORKER_CHECK_RENEWAL_URL=https://account.apple.com/account/manage
APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR=
APPLE_ACTION_WORKER_SESSION_DIR=.runtime/apple-action-sessions
APPLE_ACTION_WORKER_HEADLESS=true
APPLE_ACTION_WORKER_PROXY_SERVER=
APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=false
APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON=
APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON=
APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON=
APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON=
APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON=
ID_BUSINESS_V2_APPLE_WORKER_ENABLED=false
ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS=15000
ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP=true
ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH=3
ID_BUSINESS_V2_APPLE_WORKER_STALE_MS=600000
ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE=
ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT=
```

仓库内置一个保守的 Playwright 起点执行器：`scripts/apple-action-worker.mjs`。启用示例：

```env
APPLE_ACTION_WORKER_COMMAND=node
APPLE_ACTION_WORKER_ARGS=["scripts/apple-action-worker.mjs"]
```

`.env.example`、`.env.production.example` 和后端运行时现在默认已经使用上面的内置动作 Worker 起点。默认配置只表示执行器命令存在；`check_renewal` 可直接按续费页面断言验收，`topup`、`open_subscription`、`cancel_subscription`、`change_phone`、`change_security` 必须额外配置 Apple 官方动作配方、开启 `APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true`，并在本次任务 `inputPayload` 里带对应确认字段后才会真实点击页面。只有显式设置 `APPLE_ACTION_WORKER_DISABLED=true` 才会关闭该默认入口并转人工。

该脚本的默认策略是保守的：合同检查只返回 `manual_required`，不会登录 Apple；破坏性动作缺少配方、缺全局开关或缺任务确认字段时也只返回 `manual_required`，不会点击 Apple 官网按钮，也不会伪造成成功。配方变量必须是 JSON object，`startUrl` 和每个 `goto.url` 都必须指向 `https://*.apple.com` 官方页面，`steps` 至少包含 1 个真实页面步骤，并且必须配置 `successSelectors`、`successTexts` 或 `successTextFrom` 作为成功断言。默认确认字段分别是 `confirmTopupAutomation`、`confirmOpenSubscriptionAutomation`、`confirmCancelSubscriptionAutomation`、`confirmChangePhoneAutomation`、`confirmChangeSecurityAutomation`，也可在配方里用 `confirmationField` 覆盖。`APPLE_ACTION_WORKER_SIGN_IN_URL` 和 `APPLE_ACTION_WORKER_CHECK_RENEWAL_URL` 必须指向 Apple 官方 HTTPS 页面；误配到示例域名、中转页或非 HTTPS 页面时会直接返回 `failed`，不会继续生成 Apple 页面证据。`check_renewal` 会登录 Apple 官网并访问 `APPLE_ACTION_WORKER_CHECK_RENEWAL_URL`，只有命中 `APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR` 或任务输入里的 `expectedRenewalText` / `expectedSubscriptionText` / `expectedPageText` 时，才返回带 `applePageEvidence` 的 `success`；否则返回 `manual_required` 并保留脱敏页面证据供人工确认。旧自动化模块生产要做到原有 5/5 动作证据，仍必须用一次性测试账号分别跑出真实页面成功证据；V2 续费开通还必须单独取得 `open_subscription` 官网成功证据。

V2 续费工作台的后台循环由 `ID_BUSINESS_V2_APPLE_WORKER_*` 配置控制，默认启用并消费
`topup`、`open_subscription`、`cancel_subscription`。循环已启用不等于动作已就绪：只有命令可用、
破坏性动作开关开启、对应配方通过 Apple 官方 URL/步骤/成功断言结构校验、带任务确认字段，并且充值
和开通配置了正数自动执行上限时，管理端才显示对应动作“自动就绪”。配方无效、上限缺失/无效或任务
金额超限都会保留明确原因并转人工；金额上限和配方 hash 都进入 Worker 配置指纹，配置变化后旧证据
失效。验证码、设备确认和 CAPTCHA 转等待验证。

V2 目前只有等待验证状态和人工重试，还没有独立的一次性验证码提交入口。生产闭环必须新增 V2 专用
密文 TTL 记录和一次消费接口，不能把验证码写入备注、普通操作 payload、日志或审计，也不能复用旧
业务任务表。该 Prisma migration 完成前，遇到验证码只能人工完成 Apple 侧验证后重试，不能宣称
无人值守自动化已经通过。

V2 Worker 的官网成功必须包含匹配动作的 `applePageEvidence`，页面 URL 必须是 Apple 官方 HTTPS，
结果状态必须为 `completed`。成功后只进入 `external_succeeded_pending_settlement`；本地订单扣款、
开通记录更新与失败后的占用释放由 V2607 处理，V2606 不把官网动作成功冒充为业务结算完成。

V2 三类动作生产验收使用独立入口：

```bash
npm run acceptance:v2-stage2803:production -- \
  --input /secure/v2803-production-automation-smoke.json \
  --json
```

输入文件必须在仓库和临时目录外且权限为 `0600`，明确授权三类破坏性动作并填写当前 Worker 指纹。
命令会真实创建充值、开通和取消操作；只有三类操作都取得匹配动作的 Apple 官方页面证据并完成本地
结算，最终运行状态显示 `3/3` 和 `productionAutomationReady=true` 才通过。`--self-test` 只测试
验收器的超限、假证据和脱敏边界，固定输出 `v2803Complete=false`。

动作 Worker 启用后，后台处理 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 任务时，会把任务 ID、任务类型、Apple ID、解密后的密码、账号地区、余额快照、关联客户/服务/开通记录 ID 和任务输入 payload 通过 stdin 传给外部命令。外部命令必须在 stdout 返回：

```json
{
  "status": "success",
  "message": "done",
  "errorCode": null,
  "resultPayload": {
    "applePageEvidence": {
      "actionType": "topup",
      "pageUrl": "https://account.apple.com/billing/topup",
      "pageTitle": "Apple Account Balance",
      "completedAt": "2026-06-18T00:00:00.000Z",
      "evidenceSummary": "Top up completed on Apple official page",
      "resultState": "completed"
    }
  }
}
```

`status` 只允许 `success`、`manual_required`、`failed`。只有返回 `success` 且 `resultPayload.applePageEvidence` 有效时才会写任务成功；证据必须包含当前任务类型、`https://*.apple.com` 官方页面 URL、完成时间和页面动作摘要。成功任务会额外写入 `resultPayload.workerConfigFingerprint`，该指纹来自当前执行器命令、参数、超时、Apple 官方 URL、成功选择器、代理、会话目录、破坏性配方开关和动作配方 hash；后台生产证据只认同一指纹下的成功任务。返回 `manual_required` 会转人工；命令超时、退出码非 0、返回 JSON 无效、返回 `failed`、返回 `success` 但缺少 Apple 官方页面证据，都不会标成功。系统会对外部执行器返回的 `message` 和 `resultPayload` 做脱敏，避免 Apple ID、密码、验证码等敏感值进入任务结果或日志。

生产配置执行器后必须先跑合同检查。该检查按外部进程环境变量 > `.env.production` > `.env` 的优先级读取动作执行器命令、参数、超时、URL、selector、代理和动作配方，避免本地 Worker 配置冒充生产合同检查。它会使用合成账号 `contract-check@example.invalid` 和 `contractCheck=true`，分别向 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 发送 5 个合成任务，用于证明命令能启动、每类动作都能处理 stdin/stdout 协议、返回状态合法；strict 模式下每个合成任务不能返回 `failed`，不登录 Apple 时应返回 `manual_required`。如果执行器返回 `success`，还会校验 `resultPayload.applePageEvidence.actionType` 必须等于当前任务类型，并包含 Apple 官方页面 URL、有效时间戳和动作摘要。该检查不会使用真实 Apple ID，也不代表充值、取消订阅、手机号或密保页面动作已经完成验收。更换执行器命令、参数、超时、Apple URL、成功选择器、代理、会话目录或动作配方后，必须用当前执行器重新跑出 5 类真实 Apple 页面成功证据；旧配置指纹下的成功记录不会继续显示为当前生产可用。

```bash
npm run apple-action:contract-check -- --strict
```

`GET /api/ops/apple-action-runtime` 会按 `topup`、`cancel_subscription`、`change_phone`、`change_security`、`check_renewal` 返回 `productionVerificationByTaskType`。只有 5 类动作都各自有 `apple_action_worker` 成功任务和有效 Apple 官网页面证据时，生产动作证据才算完整；只跑通过其中一个动作会显示 1/5 待验收，不会把整个 Apple 动作 Worker 标为生产完成。

该桥接只证明系统能接入真实执行器，不代表已经完成所有 Apple 页面动作适配。生产可宣称全自动前，仍需要逐项用测试账号完成充值、取消订阅、账号维护和续费检查的真实页面联调。

## 官网更新维护

Apple 官网没有普通 Apple ID 状态查询官方 API，所以 Playwright Worker 依赖页面流程。只要 Apple 更新了登录页、按钮文案、DOM 结构、风控提示或跳转流程，Worker 就可能需要更新。

为了降低影响，真实 Worker 必须这样做：

- 把页面选择器和流程判断集中在 Worker adapter，不散落在业务 service。
- 每次执行记录 `adapterVersion`。
- 增加每日健康检查账号，验证登录入口、验证码分支和结果识别是否还有效。
- 连续失败或未知结果超过阈值时自动暂停该国家 Worker，并转人工。
- 官网更新后只升级 Worker adapter，不改业务任务表和前端任务中心。

## 已知边界

- 这不是 Apple 官方 API。
- 这不是绕过验证码或风控。
- 第一版可作为半自动运营闭环，真实全自动能力取决于 Playwright Worker、出口 IP 质量、账号风控状态和人工验证响应速度；缺少节点或运行时会等待 Worker 或转人工，不会写入伪正常结果。
- 如果 `FIRST_RELEASE_MODE=semi_auto`，真实 Apple ID Worker 可作为上线后增强；如果切到 `full_auto`，必须完成真实 Worker 联调后才能上线。
- 生产启用前需要在 Worker 机器安装 Playwright Chromium 浏览器、部署 sing-box sidecar，并用测试账号完成一次真实 Apple 页面联调；这些条件尚未完成时，仍保持生产模板默认的 Worker 入口或专用 Worker 声明，由任务等待 Worker、返回 `manual_required` 或转人工处理，不能通过关闭 Worker、系统快照或人工备注把 Apple 官网检测伪造成成功。
- 只有在使用独立 `apple-web-worker` 容器时，普通 API 进程才应由 `docker-compose.apple-worker.yml` 覆盖为 `APPLE_WEB_CHECK_WORKER_ENABLED=false`，同时设置 `APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true` 声明由专用 Worker 消费；专用 Worker 容器本身必须保持 `APPLE_WEB_CHECK_WORKER_ENABLED=true`。
