<template>
  <PageScaffold
    title="真实能力矩阵"
    group="运维与平台"
    phase="Phase 17"
    description="集中查看后台入口当前是真执行、半自动、系统快照、流程外壳还是人工标记，避免把未接执行器的能力当成已上线功能。"
  >
    <template #actions>
      <AppButton @click="() => loadRuntimeStatus({ force: true })">刷新状态</AppButton>
      <AppButton variant="soft" @click="goOpsMonitor">Apple 节点</AppButton>
      <AppButton variant="primary" @click="goAppleAutomation">Apple 自动化</AppButton>
    </template>

    <section
      id="current-settings"
      class="content-panel"
      :class="{ 'content-panel--focus-flash': currentSettingsHighlighted }"
      aria-label="当前生产设置快照"
      tabindex="-1"
    >
      <div class="panel-title-row">
        <PanelTitleHelp
          title="当前设置"
          help="只展示当前进程读取到的非敏感自动化配置和证据状态，用来确认线上到底是不是全自动、Worker 和出口节点是否具备条件。"
        />
        <div class="inline-actions">
          <StatusChip :tone="productionSettingsTone" dot>{{ productionSettingsLabel }}</StatusChip>
          <AppButton
            size="small"
            variant="soft"
            :loading="smokeInputInitRunning"
            :disabled="fullReadinessRunning || smokeInputPlanRunning || smokeInputCheckRunning"
            @click="initializeSmokeInputTemplates"
          >
            初始化 Smoke 模板
          </AppButton>
          <AppButton
            size="small"
            variant="soft"
            :loading="smokeInputPlanRunning"
            :disabled="fullReadinessRunning || smokeInputInitRunning || smokeInputCheckRunning"
            @click="runSmokeInputFillPlan"
          >
            查看填写计划
          </AppButton>
          <AppButton
            size="small"
            variant="soft"
            :loading="smokeInputCheckRunning"
            :disabled="fullReadinessRunning || smokeInputInitRunning || smokeInputPlanRunning"
            @click="runSmokeInputPreflight"
          >
            运行 Smoke 预检
          </AppButton>
          <AppButton
            size="small"
            variant="primary"
            :loading="fullReadinessRunning"
            :disabled="smokeInputInitRunning || smokeInputPlanRunning || smokeInputCheckRunning"
            @click="runFullAutomationReadiness"
          >
            运行严格门禁
          </AppButton>
        </div>
      </div>

      <div v-loading="loading" class="production-settings-grid">
        <article v-for="item in productionSettingItems" :key="item.key" class="production-setting">
          <div class="production-setting__head">
            <span>{{ item.label }}</span>
            <StatusChip :tone="item.tone" dot>{{ item.statusLabel }}</StatusChip>
          </div>
          <strong>{{ item.value }}</strong>
          <p>{{ item.hint }}</p>
          <p v-if="item.command" class="production-setting__command">命令：{{ item.command }}</p>
        </article>
      </div>

      <div class="production-verdict-grid" aria-label="当前设置结论">
        <article class="production-verdict-card">
          <span>你填的节点订阅</span>
          <strong>{{ gatewaySubscriptionVisibilityText }}</strong>
          <p>{{ gatewaySubscriptionBoundaryText }}</p>
          <div class="production-verdict-card__meta" aria-label="Apple 节点订阅脱敏详情">
            <div>
              <span>脱敏 URL</span>
              <strong>{{ gatewaySubscriptionMaskedUrlText }}</strong>
            </div>
            <div>
              <span>查询参数</span>
              <strong>{{ gatewaySubscriptionQueryText }}</strong>
            </div>
            <div>
              <span>同步结果</span>
              <strong>{{ gatewaySubscriptionSyncText }}</strong>
            </div>
          </div>
          <StatusChip :tone="gatewaySubscriptionVisibilityTone" dot>
            {{ gatewaySubscriptionVisibilityLabel }}
          </StatusChip>
        </article>
        <article class="production-verdict-card">
          <span>当前卡点</span>
          <strong>{{ primaryProductionBlocker }}</strong>
          <p>{{ primaryProductionNextStep }}</p>
          <StatusChip :tone="primaryProductionBlockerTone" dot>
            {{ primaryProductionBlockerLabel }}
          </StatusChip>
        </article>
        <article class="production-verdict-card">
          <span>下一步命令</span>
          <strong>{{ primaryProductionCommand }}</strong>
          <p>
            这个命令只作为当前配置验收入口；最终仍以生产或生产等效环境的 automation:full-ready
            结果为准。
          </p>
          <StatusChip tone="blue" dot>验收入口</StatusChip>
        </article>
      </div>

      <article
        v-if="fullReadinessResult"
        class="strict-gate-result"
        aria-label="全自动严格门禁结果"
      >
        <div class="strict-gate-result__head">
          <div>
            <span>上次严格门禁结果</span>
            <strong>{{ fullReadinessResult.message }}</strong>
          </div>
          <StatusChip :tone="fullReadinessResultTone" dot>
            {{ fullReadinessResultStatusLabel }}
          </StatusChip>
        </div>
        <p class="strict-gate-result__notice">
          {{
            fullReadinessResultFromCurrentSession
              ? '这是本次页面会话刚运行的严格门禁结果。环境变量、Worker、出口节点或平台配置变化后仍需重新运行。'
              : '这是本浏览器 24 小时内保存的上次运行结果，只用于复查；不能证明当前配置仍然通过，声明全自动前必须重新运行严格门禁。'
          }}
        </p>
        <div class="strict-gate-result__meta">
          <div>
            <span>命令</span>
            <strong>{{ fullReadinessCommand }}</strong>
          </div>
          <div v-if="fullReadinessResult.smokeInputDefaultTargetDir">
            <span>Smoke 输入目录</span>
            <strong>{{ fullReadinessResult.smokeInputDefaultTargetDir }}</strong>
          </div>
          <div v-if="formatAutomationEnvSummary(fullReadinessResult)">
            <span>Env 来源</span>
            <strong>{{ formatAutomationEnvSummary(fullReadinessResult) }}</strong>
          </div>
          <div>
            <span>退出码</span>
            <strong>{{ fullReadinessResult.exitCode ?? '-' }}</strong>
          </div>
          <div>
            <span>耗时</span>
            <strong>{{ fullReadinessResult.latencyMs }} ms</strong>
          </div>
          <div>
            <span>完成时间</span>
            <strong>{{ formatDate(fullReadinessResult.finishedAt) }}</strong>
          </div>
        </div>
        <div
          v-if="fullReadinessNextActions.length"
          class="strict-gate-result__list"
          aria-label="严格门禁下一步"
        >
          <div class="strict-gate-result__list-head">
            <span>下一步</span>
            <strong>{{ fullReadinessNextActions.length }} 项</strong>
          </div>
          <ol>
            <li v-for="item in fullReadinessNextActions" :key="item">
              <span>{{ item }}</span>
            </li>
          </ol>
        </div>
        <div
          v-if="fullReadinessFailedSections.length"
          class="strict-gate-result__list"
          aria-label="严格门禁失败段"
        >
          <div class="strict-gate-result__list-head">
            <span>还没通过</span>
            <strong>{{ fullReadinessFailedSections.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in fullReadinessFailedSections" :key="item.title">
              <strong>{{ item.title }}</strong>
              <span>{{ item.nextAction }}</span>
            </li>
          </ul>
        </div>
        <div
          v-if="fullReadinessRepairSteps.length"
          class="strict-gate-result__list"
          aria-label="严格门禁修复顺序"
        >
          <div class="strict-gate-result__list-head">
            <span>修复顺序</span>
            <strong>{{ fullReadinessRepairSteps.length }} 步</strong>
          </div>
          <ol>
            <li v-for="item in fullReadinessRepairSteps" :key="`${item.status}-${item.title}`">
              <StatusChip :tone="getRepairStepTone(item.status)" dot>{{ item.status }}</StatusChip>
              <div>
                <strong>{{ item.title }}</strong>
                <span>{{ item.action }}</span>
              </div>
            </li>
          </ol>
        </div>
        <div
          v-if="fullReadinessProductionDatabaseChecks.length"
          class="strict-gate-result__list"
          aria-label="生产数据库诊断项"
        >
          <div class="strict-gate-result__list-head">
            <span>生产库诊断</span>
            <strong>{{ fullReadinessProductionDatabaseChecks.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in fullReadinessProductionDatabaseChecks" :key="item.key">
              <StatusChip :tone="getEvidenceCheckTone(item.status)" dot>
                {{ getOpsStatusLabel(item.status) }}
              </StatusChip>
              <div>
                <strong>{{ item.label }}</strong>
                <span>{{ item.message }}</span>
                <span v-if="item.nextActions?.length">
                  下一步：{{ item.nextActions.join(' / ') }}
                </span>
              </div>
            </li>
          </ul>
        </div>
        <div
          v-if="fullReadinessSmokeInputChecks.length"
          class="strict-gate-result__list"
          aria-label="全自动 smoke 输入预检项"
        >
          <div class="strict-gate-result__list-head">
            <span>Smoke 输入预检</span>
            <strong>{{ fullReadinessSmokeInputChecks.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in fullReadinessSmokeInputChecks" :key="item.key">
              <StatusChip :tone="getEvidenceCheckTone(item.status)" dot>
                {{ getOpsStatusLabel(item.status) }}
              </StatusChip>
              <div>
                <strong>{{ item.label }}</strong>
                <span v-if="item.path">{{ item.path }}</span>
                <span>{{ item.message }}</span>
                <span v-if="item.nextActions?.length">
                  下一步：{{ item.nextActions.join(' / ') }}
                </span>
              </div>
            </li>
          </ul>
        </div>
        <div
          v-if="fullReadinessSmokeInputFillPlan.length"
          class="strict-gate-result__list"
          aria-label="全自动 smoke 待填字段"
        >
          <div class="strict-gate-result__list-head">
            <span>Smoke 待填字段</span>
            <strong>{{ fullReadinessSmokeInputFillPlan.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in fullReadinessSmokeInputFillPlan" :key="item.key">
              <StatusChip :tone="getSmokeInputFillPlanTone(item.status)" dot>
                {{ getSmokeInputFillPlanLabel(item.status) }}
              </StatusChip>
              <div>
                <strong>{{ item.label }}</strong>
                <span v-if="item.path">{{ item.path }}</span>
                <span>{{ getSmokeInputFillPlanSummary(item) }}</span>
                <span v-if="item.placeholderPaths?.length">
                  占位：{{ item.placeholderPaths.join(' / ') }}
                </span>
                <span v-if="item.missingRequiredPaths?.length">
                  缺失：{{ item.missingRequiredPaths.join(' / ') }}
                </span>
                <span v-if="item.fullAutoWarnings?.length">
                  full_auto：{{ item.fullAutoWarnings.join(' / ') }}
                </span>
                <span v-if="item.pathArg || item.envKey">
                  传参：{{ item.pathArg || '-' }} / {{ item.envKey || '-' }}
                </span>
                <span v-if="item.smokeCommand">运行：{{ item.smokeCommand }}</span>
                <span v-if="item.guidance">{{ item.guidance }}</span>
              </div>
            </li>
          </ul>
        </div>
        <div
          v-if="fullReadinessEvidenceChecks.length"
          class="strict-gate-result__list"
          aria-label="严格门禁自动化证据项"
        >
          <div class="strict-gate-result__list-head">
            <span>证据项</span>
            <strong>{{ fullReadinessEvidenceChecks.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in fullReadinessEvidenceChecks" :key="item.key">
              <StatusChip :tone="getEvidenceCheckTone(item.status)" dot>
                {{ getOpsStatusLabel(item.status) }}
              </StatusChip>
              <div>
                <strong>{{ item.key }}</strong>
                <span>{{ item.message }}</span>
                <span v-if="item.nextActions?.length">
                  下一步：{{ item.nextActions.join(' / ') }}
                </span>
              </div>
            </li>
          </ul>
        </div>
        <div
          v-if="fullReadinessAppleWebRuntimeChecks.length"
          class="strict-gate-result__list"
          aria-label="Apple 官网运行时预检项"
        >
          <div class="strict-gate-result__list-head">
            <span>Apple 官网预检</span>
            <strong>{{ fullReadinessAppleWebRuntimeChecks.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in fullReadinessAppleWebRuntimeChecks" :key="item.key">
              <StatusChip :tone="getEvidenceCheckTone(item.status)" dot>
                {{ getOpsStatusLabel(item.status) }}
              </StatusChip>
              <div>
                <strong>{{ item.label }}</strong>
                <span>{{ item.message }}</span>
              </div>
            </li>
          </ul>
        </div>
        <pre class="strict-gate-result__output">{{ fullReadinessResult.outputTail }}</pre>
      </article>
      <article
        v-else-if="smokeInputPlanResult"
        class="strict-gate-result"
        aria-label="Smoke 输入填写计划结果"
      >
        <div class="strict-gate-result__head">
          <div>
            <span>Smoke 输入填写计划</span>
            <strong>{{ smokeInputPlanResult.message }}</strong>
          </div>
          <StatusChip :tone="smokeInputPlanResult.ok ? 'green' : 'orange'" dot>
            {{ smokeInputPlanResult.ok ? '待真实 smoke' : '待填真实值' }}
          </StatusChip>
        </div>
        <div class="strict-gate-result__meta">
          <div>
            <span>Smoke 输入目录</span>
            <strong>{{ smokeInputPlanResult.defaultTargetDir ?? '-' }}</strong>
          </div>
          <div v-if="formatAutomationEnvSummary(smokeInputPlanResult)">
            <span>Env 来源</span>
            <strong>{{ formatAutomationEnvSummary(smokeInputPlanResult) }}</strong>
          </div>
          <div>
            <span>完成时间</span>
            <strong>{{ formatDate(smokeInputPlanResult.finishedAt) }}</strong>
          </div>
          <div>
            <span>耗时</span>
            <strong>{{ smokeInputPlanResult.latencyMs }} ms</strong>
          </div>
        </div>
        <div
          v-if="smokeInputPlanResult.nextActions?.length"
          class="strict-gate-result__list"
          aria-label="Smoke 输入填写计划下一步"
        >
          <div class="strict-gate-result__list-head">
            <span>下一步</span>
            <strong>{{ smokeInputPlanResult.nextActions.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in smokeInputPlanResult.nextActions" :key="item">
              <div>
                <strong>{{ item }}</strong>
              </div>
            </li>
          </ul>
        </div>
        <div class="strict-gate-result__list" aria-label="Smoke 输入填写计划项">
          <div class="strict-gate-result__list-head">
            <span>Smoke 待填字段</span>
            <strong>{{ fullReadinessSmokeInputFillPlan.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in fullReadinessSmokeInputFillPlan" :key="item.key">
              <StatusChip :tone="getSmokeInputFillPlanTone(item.status)" dot>
                {{ getSmokeInputFillPlanLabel(item.status) }}
              </StatusChip>
              <div>
                <strong>{{ item.label }}</strong>
                <span v-if="item.path">{{ item.path }}</span>
                <span>{{ getSmokeInputFillPlanSummary(item) }}</span>
                <span v-if="item.placeholderPaths?.length">
                  占位：{{ item.placeholderPaths.join(' / ') }}
                </span>
                <span v-if="item.missingRequiredPaths?.length">
                  缺失：{{ item.missingRequiredPaths.join(' / ') }}
                </span>
                <span v-if="item.fullAutoWarnings?.length">
                  full_auto：{{ item.fullAutoWarnings.join(' / ') }}
                </span>
                <span v-if="item.pathArg || item.envKey">
                  传参：{{ item.pathArg || '-' }} / {{ item.envKey || '-' }}
                </span>
                <span v-if="item.smokeCommand">运行：{{ item.smokeCommand }}</span>
                <span v-if="item.guidance">{{ item.guidance }}</span>
              </div>
            </li>
          </ul>
        </div>
        <pre class="strict-gate-result__output">{{ smokeInputPlanResult.outputTail }}</pre>
      </article>
      <article
        v-else-if="smokeInputCheckResult"
        class="strict-gate-result"
        aria-label="Smoke 输入预检结果"
      >
        <div class="strict-gate-result__head">
          <div>
            <span>Smoke 输入预检结果</span>
            <strong>{{ smokeInputCheckResult.message }}</strong>
          </div>
          <StatusChip :tone="smokeInputCheckResult.ok ? 'green' : 'red'" dot>
            {{ smokeInputCheckResult.ok ? '预检通过' : '预检未通过' }}
          </StatusChip>
        </div>
        <div class="strict-gate-result__meta">
          <div>
            <span>Smoke 输入目录</span>
            <strong>{{ smokeInputCheckResult.defaultTargetDir ?? '-' }}</strong>
          </div>
          <div v-if="formatAutomationEnvSummary(smokeInputCheckResult)">
            <span>Env 来源</span>
            <strong>{{ formatAutomationEnvSummary(smokeInputCheckResult) }}</strong>
          </div>
          <div>
            <span>完成时间</span>
            <strong>{{ formatDate(smokeInputCheckResult.finishedAt) }}</strong>
          </div>
          <div>
            <span>耗时</span>
            <strong>{{ smokeInputCheckResult.latencyMs }} ms</strong>
          </div>
        </div>
        <div
          v-if="smokeInputCheckResult.nextActions?.length"
          class="strict-gate-result__list"
          aria-label="Smoke 输入预检下一步"
        >
          <div class="strict-gate-result__list-head">
            <span>下一步</span>
            <strong>{{ smokeInputCheckResult.nextActions.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in smokeInputCheckResult.nextActions" :key="item">
              <div>
                <strong>{{ item }}</strong>
              </div>
            </li>
          </ul>
        </div>
        <div class="strict-gate-result__list" aria-label="Smoke 输入预检项">
          <div class="strict-gate-result__list-head">
            <span>Smoke 输入预检</span>
            <strong>{{ fullReadinessSmokeInputChecks.length }} 项</strong>
          </div>
          <ul>
            <li v-for="item in fullReadinessSmokeInputChecks" :key="item.key">
              <StatusChip :tone="getEvidenceCheckTone(item.status)" dot>
                {{ getOpsStatusLabel(item.status) }}
              </StatusChip>
              <div>
                <strong>{{ item.label }}</strong>
                <span v-if="item.path">{{ item.path }}</span>
                <span>{{ item.message }}</span>
                <span v-if="item.nextActions?.length">
                  下一步：{{ item.nextActions.join(' / ') }}
                </span>
              </div>
            </li>
          </ul>
        </div>
      </article>
    </section>

    <section class="content-panel" aria-label="真实能力概览">
      <div class="detail-note-grid capability-summary-grid">
        <div v-for="item in summaryCards" :key="item.label" class="detail-note-item">
          <span>{{ item.label }}</span>
          <strong>{{ item.value }}</strong>
          <span>{{ item.hint }}</span>
        </div>
      </div>
    </section>

    <section class="content-panel" aria-label="实时运行状态">
      <div class="panel-title-row">
        <PanelTitleHelp
          title="实时证据"
          help="这里读取当前后台已有运维接口，显示 Worker、Apple 出口节点和平台配置检查的当前状态。"
        />
        <div class="inline-actions">
          <StatusChip :tone="runtimeReadyTone" dot>{{ runtimeReadyLabel }}</StatusChip>
        </div>
      </div>

      <ListRequestError
        v-if="loadError"
        title="运行状态加载失败"
        :message="loadError"
        @retry="() => loadRuntimeStatus({ force: true })"
      />

      <div v-loading="loading" class="capability-runtime-grid">
        <article class="capability-runtime-card">
          <div class="capability-runtime-card__head">
            <div>
              <span>Apple 官网 Worker</span>
              <strong>{{ workerStatus?.name ?? '自动化 Worker' }}</strong>
            </div>
            <OpsStatusTag :status="workerStatus?.status ?? 'unknown'" />
          </div>
          <p>{{ workerStatus?.message ?? '等待读取 Worker 状态' }}</p>
          <div class="capability-runtime-card__meta">
            <span>最近检查</span>
            <strong>{{ formatDate(workerStatus?.checkedAt) }}</strong>
          </div>
        </article>

        <article class="capability-runtime-card">
          <div class="capability-runtime-card__head">
            <div>
              <span>Apple 运行时诊断</span>
              <strong>{{ runtimeDiagnostics?.name ?? '等待读取' }}</strong>
            </div>
            <OpsStatusTag :status="runtimeDiagnostics?.status ?? 'unknown'" />
          </div>
          <p>{{ runtimeDiagnostics?.message ?? '等待读取 Playwright 和代理运行条件。' }}</p>
          <div class="capability-runtime-card__meta">
            <span>Chromium</span>
            <strong>{{ formatRuntimeCheck('playwright_chromium') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>代理 / sing-box</span>
            <strong>{{ formatRuntimeCheck('proxy_or_sidecar') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>会话目录</span>
            <strong>{{ formatRuntimeCheck('session_dir') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>生产联调</span>
            <strong>{{ formatRuntimeCheck('production_verification') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>配置指纹</span>
            <strong>{{ formatAppleWebWorkerConfigFingerprint() }}</strong>
          </div>
        </article>

        <article class="capability-runtime-card">
          <div class="capability-runtime-card__head">
            <div>
              <span>Apple 动作 Worker</span>
              <strong>{{ actionRuntimeDiagnostics?.name ?? '等待读取' }}</strong>
            </div>
            <OpsStatusTag :status="actionRuntimeDiagnostics?.status ?? 'unknown'" />
          </div>
          <p>{{ actionRuntimeDiagnostics?.message ?? '等待读取高风险动作执行器运行条件。' }}</p>
          <div class="capability-runtime-card__meta">
            <span>命令配置</span>
            <strong>{{ formatActionRuntimeCheck('action_worker_command') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>参数解析</span>
            <strong>{{ formatActionRuntimeCheck('action_worker_args') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>合同检查</span>
            <strong>{{ formatActionRuntimeCheck('contract_check_required') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>动作证据</span>
            <strong>{{ formatActionRuntimeCheck('production_verification') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>逐动作证据</span>
            <strong>{{ formatActionTaskProductionEvidence() }}</strong>
          </div>
        </article>

        <article class="capability-runtime-card">
          <div class="capability-runtime-card__head">
            <div>
              <span>Apple 余额 Worker</span>
              <strong>{{ balanceRuntimeDiagnostics?.name ?? '等待读取' }}</strong>
            </div>
            <OpsStatusTag :status="balanceRuntimeDiagnostics?.status ?? 'unknown'" />
          </div>
          <p>{{ balanceRuntimeDiagnostics?.message ?? '等待读取余额执行器运行条件。' }}</p>
          <div class="capability-runtime-card__meta">
            <span>命令配置</span>
            <strong>{{ formatBalanceRuntimeCheck('balance_worker_command') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>参数解析</span>
            <strong>{{ formatBalanceRuntimeCheck('balance_worker_args') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>合同检查</span>
            <strong>{{ formatBalanceRuntimeCheck('contract_check_required') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>余额证据</span>
            <strong>{{ formatBalanceRuntimeCheck('production_verification') }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>配置指纹</span>
            <strong>{{ formatBalanceWorkerConfigFingerprint() }}</strong>
          </div>
        </article>

        <article class="capability-runtime-card">
          <div class="capability-runtime-card__head">
            <div>
              <span>Apple 出口节点</span>
              <strong>{{ gatewayAvailability }}</strong>
            </div>
            <StatusChip :tone="gatewayTone" dot>{{ gatewayLabel }}</StatusChip>
          </div>
          <p>{{ gatewayMessage }}</p>
          <div class="capability-runtime-card__meta">
            <span>订阅来源</span>
            <strong>{{ gatewayStatus?.subscriptionHost ?? '-' }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>上次同步</span>
            <strong>{{ formatDate(gatewayStatus?.lastSyncedAt) }}</strong>
          </div>
        </article>

        <article class="capability-runtime-card">
          <div class="capability-runtime-card__head">
            <div>
              <span>平台 Adapter</span>
              <strong>{{ platformBusinessApiEvidenceSummary }}</strong>
            </div>
            <StatusChip :tone="platformAdapterTone" dot>{{ platformAdapterLabel }}</StatusChip>
          </div>
          <p>
            通用 OAuth 已支持 code 换 token、refresh token 手动/临期刷新、可配置真实 Ping、
            HMAC-SHA256 请求签名/回调验签、签名原文模板和 hex/base64 摘要；业务 API 已有通用
            Adapter，下方只统计当前配置指纹下已有真实成功日志的业务操作；full_auto 仍以严格门禁
            platform_business_api 证据为准。
          </p>
          <div class="capability-runtime-card__meta">
            <span>平台数量</span>
            <strong>{{ platformStatuses.length }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>授权配置</span>
            <strong>{{ platformAdapterSummary }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>操作模板</span>
            <strong>{{ platformBusinessApiOperationCount }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>真实联调</span>
            <strong>{{ platformBusinessApiVerifiedCount }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>必需操作</span>
            <strong>{{ platformBusinessApiRequiredCoverageSummary }}</strong>
          </div>
          <div class="capability-runtime-card__meta">
            <span>严格门禁</span>
            <strong>{{ platformBusinessApiEvidenceGateSummary }}</strong>
          </div>
        </article>
      </div>
    </section>

    <section class="content-panel" aria-label="能力矩阵">
      <div class="panel-title-row">
        <PanelTitleHelp
          title="能力边界"
          help="每一行都按当前真实执行能力归类；只有真实执行器或外部 API 回执能证明自动成功。"
        />
        <div class="inline-actions">
          <StatusChip tone="blue" dot>{{ capabilityRows.length }} 个入口</StatusChip>
        </div>
      </div>

      <div class="toolbar">
        <el-input
          v-model="keyword"
          class="toolbar-search"
          placeholder="搜索入口、边界、后续动作"
          clearable
        />
        <el-select v-model="statusFilter" class="toolbar-select" placeholder="能力状态" clearable>
          <el-option
            v-for="option in statusOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
      </div>

      <el-table class="desktop-data-table" :data="filteredCapabilityRows" row-key="id">
        <template #empty>
          <div class="apple-core-empty-state">
            <strong>暂无匹配入口</strong>
            <span>清空筛选后查看全部真实能力边界。</span>
          </div>
        </template>
        <el-table-column label="业务区" width="140" prop="domain" />
        <el-table-column label="入口" min-width="220">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <div class="muted-block">{{ row.proof }}</div>
          </template>
        </el-table-column>
        <el-table-column label="当前状态" width="140">
          <template #default="{ row }">
            <StatusChip :tone="getCapabilityTone(row.status)" dot>
              {{ getCapabilityStatusLabel(row.status) }}
            </StatusChip>
          </template>
        </el-table-column>
        <el-table-column label="真实边界" min-width="340" prop="boundary" />
        <el-table-column label="后续完善" min-width="260" prop="nextAction" />
      </el-table>

      <div v-if="filteredCapabilityRows.length" class="mobile-record-list">
        <article v-for="row in filteredCapabilityRows" :key="row.id" class="mobile-record-card">
          <div class="mobile-record-card__head">
            <div class="mobile-record-card__title">
              <strong>{{ row.name }}</strong>
              <span>{{ row.domain }} · {{ row.proof }}</span>
            </div>
            <StatusChip :tone="getCapabilityTone(row.status)" dot>
              {{ getCapabilityStatusLabel(row.status) }}
            </StatusChip>
          </div>
          <div class="mobile-record-card__meta">
            <div>
              <span>真实边界</span>
              <strong>{{ row.boundary }}</strong>
            </div>
            <div>
              <span>后续完善</span>
              <strong>{{ row.nextAction }}</strong>
            </div>
          </div>
        </article>
      </div>
    </section>
  </PageScaffold>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus';
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getApiErrorMessage } from '@/api/client';
import { opsApi } from '@/api/system';
import AppButton from '@/components/ui/AppButton.vue';
import ListRequestError from '@/components/ui/ListRequestError.vue';
import OpsStatusTag from '@/components/ui/OpsStatusTag.vue';
import PageScaffold from '@/components/ui/PageScaffold.vue';
import PanelTitleHelp from '@/components/ui/PanelTitleHelp.vue';
import StatusChip from '@/components/ui/StatusChip.vue';
import { usePageRefresh } from '@/composables/pageRefresh';
import {
  loadLastFullAutomationReadinessResult,
  saveLastFullAutomationReadinessResult
} from '@/utils/fullAutomationReadinessHistory';
import type {
  AppleActionRuntimeDiagnostics,
  AppleBalanceRuntimeDiagnostics,
  AppleWebGatewayStatus,
  AppleWebRuntimeDiagnostics,
  FullAutomationReadinessRunResult,
  FullAutomationSmokeInputsCheckResult,
  FullAutomationSmokeInputsInitResult,
  FullAutomationSmokeInputsPlanResult,
  OpsComponentStatus,
  PlatformAuthorizationConfig,
  PlatformInterfaceStatus
} from '@/types/system';

type CapabilityStatus =
  | 'real'
  | 'partial'
  | 'semi_auto'
  | 'snapshot'
  | 'shell'
  | 'manual'
  | 'pending';
type StatusTone = 'blue' | 'green' | 'orange' | 'red' | 'purple' | 'cyan' | 'neutral';

interface CapabilityRow {
  id: string;
  domain: string;
  name: string;
  status: CapabilityStatus;
  boundary: string;
  proof: string;
  nextAction: string;
}

interface LoadOptions {
  background?: boolean;
  force?: boolean;
}

interface ProductionSettingItem {
  key: string;
  label: string;
  value: string;
  statusLabel: string;
  hint: string;
  tone: StatusTone;
  command?: string;
}

const router = useRouter();
const route = useRoute();

const loading = ref(false);
const loadError = ref('');
const workerStatus = ref<OpsComponentStatus | null>(null);
const runtimeDiagnostics = ref<AppleWebRuntimeDiagnostics | null>(null);
const actionRuntimeDiagnostics = ref<AppleActionRuntimeDiagnostics | null>(null);
const balanceRuntimeDiagnostics = ref<AppleBalanceRuntimeDiagnostics | null>(null);
const gatewayStatus = ref<AppleWebGatewayStatus | null>(null);
const platformStatuses = ref<PlatformInterfaceStatus[]>([]);
const platformAuthorizationDetails = ref<PlatformAuthorizationConfig[]>([]);
const platformAuthorizationDetailFailureCount = ref(0);
const fullReadinessRunning = ref(false);
const smokeInputInitRunning = ref(false);
const smokeInputPlanRunning = ref(false);
const smokeInputCheckRunning = ref(false);
const fullReadinessResult = ref<FullAutomationReadinessRunResult | null>(null);
const smokeInputPlanResult = ref<FullAutomationSmokeInputsPlanResult | null>(null);
const smokeInputCheckResult = ref<FullAutomationSmokeInputsCheckResult | null>(null);
const fullReadinessResultFromCurrentSession = ref(false);
const keyword = ref('');
const statusFilter = ref<CapabilityStatus | ''>('');
const activatedOnce = ref(false);
const currentSettingsHighlighted = ref(false);
let currentSettingsHighlightTimer: ReturnType<typeof setTimeout> | null = null;

const CURRENT_SETTINGS_HASH = '#current-settings';

const capabilityRows: CapabilityRow[] = [
  {
    id: 'apple-status-check',
    domain: 'Apple ID',
    name: 'ID 状态检测',
    status: 'real',
    boundary: '只有 Apple 官网 Worker 登录进入账号页，或人工登录官网明确回写，才能判定 normal。',
    proof: 'Worker/人工官网证据',
    nextAction: '继续完善验证码接力、页面适配和健康账号。'
  },
  {
    id: 'apple-balance-snapshot',
    domain: 'Apple ID',
    name: 'ID 余额查询',
    status: 'partial',
    boundary:
      '默认使用内置 Apple 余额 Worker 起点读取 Apple 官网页面；也可显式配置 APPLE_BALANCE_WORKER_COMMAND。只有执行器 success、余额合法、带 Apple 官网页面证据且配置指纹匹配时才算实时余额成功；显式禁用 Worker 时才退回系统余额快照参考并转人工。',
    proof:
      'APPLE_BALANCE_WORKER_COMMAND / apple-balance-runtime / workerConfigFingerprint / apple-balance:contract-check / resultPayload.source = apple_balance_worker 或 system_snapshot',
    nextAction: '逐项验收 Apple 官网余额页面 adapter，并接入余额差异对账流程。'
  },
  {
    id: 'apple-gift-card-balance',
    domain: 'Apple ID',
    name: '礼品卡余额查询',
    status: 'real',
    boundary: '配置执行器后访问 Apple 官方礼品卡余额页，验证码或页面识别失败会转人工。',
    proof: '本机脚本/页面结果',
    nextAction: '增强会话维护、失败重试和查询账号管理。'
  },
  {
    id: 'apple-official-price',
    domain: 'Apple ID',
    name: '官方价格巡检',
    status: 'real',
    boundary:
      '访问来源 URL；只有页面、API 或浏览器渲染结果真实解析到价格才生成快照。内置 provider 目录只做人工核对参考，不能用目录价写成功或自动同步业务价格。',
    proof: '来源 URL / 页面或 API 解析结果 / 快照 / review',
    nextAction: '补更多官方来源适配和变更比对。'
  },
  {
    id: 'apple-maintenance-actions',
    domain: 'Apple ID',
    name: '充值 / 取消订阅 / 改手机号 / 改密保',
    status: 'partial',
    boundary:
      '默认使用内置 Apple 动作 Worker 起点，也可显式配置 APPLE_ACTION_WORKER_COMMAND。只有 apple_action_worker success 且带 Apple 官网页面证据才写成功；充值、取消订阅、改手机号、改密保等动作还必须有对应 Apple 官方页面配方和本次任务确认字段，后台按 5 类动作逐项展示生产动作证据。',
    proof:
      'APPLE_ACTION_WORKER_COMMAND / apple-action-runtime productionVerificationByTaskType / apple-action:contract-check / 任务执行结果',
    nextAction: '逐项接入并验收真实 Apple 官网 Worker adapter。'
  },
  {
    id: 'platform-authorization',
    domain: '平台接口',
    name: '平台授权配置',
    status: 'partial',
    boundary:
      '支持加密保存凭据、通用 OAuth code 换 token、refresh token 手动/临期刷新、HMAC-SHA256 Ping 签名、签名原文模板、hex/base64 摘要和 OAuth 回调验签；示例授权/Token 地址、缺少 App Key / Refresh Token 或非法回调参数会在请求前拦截并写 requestCount=0、externalRequestSent=false；不证明订单、发货或退款 API 已接通。',
    proof:
      'system_parameters / oauth_callback / oauth_token_exchange / oauth_token_refresh / platform_api_ping logs',
    nextAction: '按真实平台文档补专用业务模板并逐平台联调。'
  },
  {
    id: 'platform-check',
    domain: '平台接口',
    name: '平台配置检查',
    status: 'partial',
    boundary:
      '文件存储、自动化服务等组件可检查；配置 Ping URL 后会真实请求外部平台 API，可选 HMAC-SHA256 签名、签名原文模板和 hex/base64 摘要；示例域名、缺 Token/Secret、签名模板错误或 Telegram 仅有配置会在请求前拦截并写 requestCount=0、externalRequestSent=false。',
    proof: 'platform_sync_logs',
    nextAction: '按平台接入订单、发货和退款 API。'
  },
  {
    id: 'platform-business-api',
    domain: '平台接口',
    name: '平台业务 API 调用',
    status: 'partial',
    boundary:
      '按业务 API URL 或操作模板真实请求外部平台；后台会按必需操作覆盖检查订单同步、发货回传、退款查询等模板是否齐全，缺必需操作时不能声明平台业务 API 全链路已接通；示例 URL 会被后端拦截，模板变量缺失、幂等重复、请求头/签名/URL 模板错误会在请求前拦截并写 requestCount=0、externalRequestSent=false；只有 HTTP 和回执都成功才写成功日志。',
    proof: 'businessApiOperations / platform_sync_logs',
    nextAction: '按真实平台文档补齐必需操作模板，替换 URL、字段、签名规则和成功码并逐平台联调。'
  },
  {
    id: 'telegram-test',
    domain: '通知',
    name: 'Telegram 测试发送',
    status: 'real',
    boundary: '通知中心 Telegram 测试会真实调用 Telegram API，并按 API 结果展示成功或失败。',
    proof: 'Telegram API response',
    nextAction: '保留生产上线人工确认门禁。'
  },
  {
    id: 'code-match-lock',
    domain: '兑换码',
    name: '订单匹配与锁码',
    status: 'real',
    boundary: '按 SKU/面值匹配兑换码库存并锁定，写入订单和库存台账。',
    proof: 'code_orders / redeem_codes',
    nextAction: '继续优化匹配规则和异常转人工。'
  },
  {
    id: 'code-delivery-content',
    domain: '兑换码',
    name: '生成发货内容',
    status: 'semi_auto',
    boundary: '生成可复制的发货内容，不代表已经发给外部平台买家。',
    proof: 'delivery content / manual confirm',
    nextAction: '用于人工发货或外部发货前预览。'
  },
  {
    id: 'code-manual-delivery-confirm',
    domain: '兑换码',
    name: '人工确认发货',
    status: 'semi_auto',
    boundary:
      'deliver 是人工确认入口，必须显式确认 confirmManualDelivery=true；不会请求外部平台，审计记录 completionSource=manual_operator_confirmation 和 externalRequestSent=false。',
    proof: 'POST /codes/orders/:id/deliver / delivery_logs / audit_logs',
    nextAction: '真实外部平台发货必须走 deliver-external。'
  },
  {
    id: 'code-external-delivery',
    domain: '兑换码',
    name: '外部平台发货',
    status: 'real',
    boundary:
      '按来源平台配置的发货接口真实 HTTP POST；示例 URL 和平台限流会在解密完整兑换码和发起请求前被后端拦截，限流会先用数据库事务预占用最近 60 秒平台名额；只有接口成功才写已发货，失败会写失败状态和日志。',
    proof: 'deliver-external / platform_sync_logs / delivery_logs',
    nextAction: '继续按具体平台文档补业务 URL、字段、请求头、回执字段和队列化重试。'
  },
  {
    id: 'code-delivery-auto',
    domain: '兑换码',
    name: 'deliveryMode=auto',
    status: 'real',
    boundary:
      '新建兑换码业务不能直接选择 auto；已有业务编辑切换 auto 前必须有平台映射、真实 Adapter 配置和当前配置后的真实 HTTP 2xx 成功回执证据。订单匹配锁码后会立即调用来源平台真实外部发货 Adapter；只有平台成功回执后才确认发货，未配置、示例 URL、限流、超时或失败回执都会写失败状态和通知。',
    proof: 'deliveryMode=auto / deliverExternal / platform_sync_logs / delivery_logs',
    nextAction: '补充队列重试和逐平台字段映射。'
  },
  {
    id: 'code-after-sale-external-reissue',
    domain: '兑换码',
    name: '售后外部补发',
    status: 'real',
    boundary:
      'reissue 只生成补发内容和锁定新码；deliver-external 会真实调用来源平台发货 Adapter，示例 URL 和平台限流会在解密完整兑换码和发起请求前被拦截，只有平台明确成功回执才完成售后单，失败不会伪造完成；complete 是线下已发出的人工兜底，必须显式确认 confirmManualDelivery=true，审计记录 externalRequestSent=false。',
    proof: 'after-sales deliver-external / platform_sync_logs / delivery_logs',
    nextAction: '补充队列重试和逐平台补发字段映射。'
  },
  {
    id: 'data-backup-restore',
    domain: '数据中心',
    name: '备份 / 恢复演练 / 导入 / 导出',
    status: 'real',
    boundary:
      '只有 execute 接口调用真实脚本或导入导出器后才能写 success；含敏感字段导出创建、执行和下载都会检查 sensitive_export 开关，未启用时后端拒绝。',
    proof: '执行器结果 / 文件 / 审计日志',
    nextAction: '增强异地备份、恢复 runbook、更多导入模块和字段级脱敏策略。'
  },
  {
    id: 'data-manual-status',
    domain: '数据中心',
    name: '人工状态按钮',
    status: 'manual',
    boundary: '人工接口不得写 success；真实成功只能由执行器写入。',
    proof: '后端 status guard',
    nextAction: '如需人工验收，新增专用枚举或验收字段。'
  },
  {
    id: 'data-recycle-restore',
    domain: '数据中心',
    name: '回收站恢复',
    status: 'partial',
    boundary: '支持的软删除对象会在事务内恢复原业务表；不支持对象或找不到业务对象会失败。',
    proof: '业务表 deletedAt=null / restoredAt',
    nextAction: '继续扩展更多对象类型和恢复冲突预检。'
  },
  {
    id: 'data-clean-merge',
    domain: '数据中心',
    name: '数据清理 / 重复合并',
    status: 'partial',
    boundary:
      '回收站已恢复记录、过期登录会话、旧定时任务日志、已读通知日志、旧平台接口日志、旧错误日志、过期导入文件、过期导出文件八类清理支持只读影响预览和真实执行；预览只做 count，执行才删除安全范围内记录或过期文件；重复客户合并会事务迁移客户关联并软删除重复客户；未接入执行器的清理/合并模块会在创建阶段拒绝，不会作为任务台账伪装存在。',
    proof: '清理/合并 execute 接口 / 任务台账',
    nextAction: '为更多清理类型补只读预览和真实执行器。'
  },
  {
    id: 'system-announcement-banner',
    domain: '系统配置',
    name: '系统公告展示',
    status: 'real',
    boundary:
      '公告真实保存和审计后，AdminLayout 会通过 active announcements 接口读取启用、未删除且在开始/结束时间窗口内的最多 5 条公告，并展示给已登录后台用户；该能力不是外部客户网站公告。',
    proof: '/maintenance/announcements/active / AdminLayout global banner / app_announcements',
    nextAction: '如需客户前台公告，再接入对应前台站点或外部渠道发布链。'
  },
  {
    id: 'maintenance-mode-guard',
    domain: '系统配置',
    name: '维护模式拦截',
    status: 'real',
    boundary:
      '保存维护模式后，Admin 前端会读取公开只读状态接口并通过 router guard 拦截非允许角色进入业务页面，引导到维护模式页；该能力作用于后台前端路由，不等于外层网关或 API 防火墙。',
    proof: '/maintenance/mode/public / router.beforeEach / SystemStateView',
    nextAction: '如需生产网关级维护页，再接入 Nginx/CDN/API 网关层拦截。'
  },
  {
    id: 'feature-flag-config',
    domain: '系统配置',
    name: '功能开关配置',
    status: 'partial',
    boundary:
      '当前支持真实保存、查询和审计，并提供有效开关快照给 Admin 前端；已声明 featureFlagKey 的模块会真实隐藏菜单、清理页签并在路由层拦截直接访问；后端数据中心会读取 sensitive_export 拦截含敏感字段导出。当前已接入 apple_automation_worker 控制 ID 自动化工作台入口，已接入 sensitive_export 控制敏感导出创建、执行和下载；未声明 featureFlagKey 且未被后端业务读取的普通 key 仍只是配置记录。',
    proof:
      'feature_flags / /maintenance/feature-flags/effective / AdminLayout menu filter / router guard / data export guard',
    nextAction: '继续把需要灰度或快速熔断的模块逐个声明 featureFlagKey，并补更多后端业务读取。'
  },
  {
    id: 'menu-theme-config',
    domain: '系统配置',
    name: '菜单配置 / 主题配置',
    status: 'partial',
    boundary:
      '当前是真实保存、查询和审计的配置库，并由 AdminLayout 运行时读取后应用。菜单配置会影响后台菜单、全局搜索、工作区页签和当前页面落点，支持折叠默认值、徽标显示、隐藏模块、置顶模块、隐藏分组、分组排序和模块排序；系统配置入口会被保护，避免误隐藏后无法恢复。主题配置会通过根容器 class 和 CSS 变量影响主色、密度、侧边栏明暗和表格斑马纹；非法颜色或接口失败会回退默认主题。',
    proof:
      'maintenance_menu_config / maintenance_theme_config / useMaintenanceConfigStore / AdminLayout runtime menu filter / theme CSS variables',
    nextAction: '继续补可视化配置表单、更多主题变量和可审计的配置预览。'
  }
];

const statusOptions: Array<{ label: string; value: CapabilityStatus }> = [
  { label: '真实执行', value: 'real' },
  { label: '部分真实', value: 'partial' },
  { label: '半自动', value: 'semi_auto' },
  { label: '系统快照', value: 'snapshot' },
  { label: '流程外壳', value: 'shell' },
  { label: '人工标记', value: 'manual' },
  { label: '待接入', value: 'pending' }
];

const filteredCapabilityRows = computed(() => {
  const normalizedKeyword = keyword.value.trim().toLowerCase();
  return capabilityRows.filter((row) => {
    const matchesStatus = statusFilter.value ? row.status === statusFilter.value : true;
    const haystack = [row.domain, row.name, row.boundary, row.proof, row.nextAction]
      .join(' ')
      .toLowerCase();
    const matchesKeyword = normalizedKeyword ? haystack.includes(normalizedKeyword) : true;
    return matchesStatus && matchesKeyword;
  });
});

const summaryCards = computed(() =>
  statusOptions.map((option) => {
    const count = capabilityRows.filter((row) => row.status === option.value).length;
    return {
      label: option.label,
      value: String(count),
      hint: getSummaryHint(option.value)
    };
  })
);

const gatewayAvailability = computed(() => {
  const status = gatewayStatus.value;
  if (!status) return '-';
  return `${status.availableNodeCount} / ${status.nodeCount}`;
});

const gatewayTone = computed<StatusTone>(() => {
  const status = gatewayStatus.value;
  if (!status) return 'neutral';
  if (!status.configured) return 'orange';
  if (status.availableNodeCount <= 0) return 'red';
  if (status.availableNodeCount < status.nodeCount) return 'orange';
  return 'green';
});

const gatewayLabel = computed(() => {
  const status = gatewayStatus.value;
  if (!status) return '读取中';
  if (!status.configured) return '未配置';
  if (status.availableNodeCount <= 0) return '无可用节点';
  return '有可用节点';
});

const gatewayMessage = computed(() => {
  const status = gatewayStatus.value;
  if (!status) return '等待读取 Apple 出口节点状态。';
  if (!status.configured) return '还没有保存 Apple 节点订阅，官网状态检测会等待 Worker 或转人工。';
  const countries = status.countrySummary
    .map((item) => `${formatCountryCode(item.countryCode)} ${item.available}/${item.total}`)
    .join(' · ');
  return countries || '订阅已保存，但还没有同步出节点。';
});

const platformAdapterSummary = computed(() => {
  if (!platformStatuses.value.length) return '未读取';
  const configuredCount = platformStatuses.value.filter((item) =>
    ['configured', 'expiring'].includes(item.authorizationStatus)
  ).length;
  return `${configuredCount} / ${platformStatuses.value.length} 已配置`;
});

const platformBusinessApiEvidenceItems = computed(() =>
  platformAuthorizationDetails.value.flatMap((item) =>
    item.businessApiOperationEvidence.map((evidence) => ({
      ...evidence,
      platform: item.platform,
      displayName: item.displayName
    }))
  )
);

const platformBusinessApiVerifiedEvidenceItems = computed(() =>
  platformBusinessApiEvidenceItems.value.filter((item) => item.verified)
);

const platformBusinessApiMissingRequiredOperationItems = computed(() =>
  platformAuthorizationDetails.value.flatMap((item) =>
    (item.businessApiMissingRequiredOperations ?? []).map((operation) => ({
      platform: item.platform,
      displayName: item.displayName,
      operation
    }))
  )
);

const platformBusinessApiOperationCount = computed(() => {
  const count = platformBusinessApiEvidenceItems.value.length;
  if (!platformStatuses.value.length) return '未读取';
  if (platformAuthorizationDetailFailureCount.value > 0) {
    return `${count} 个当前配置操作，${platformAuthorizationDetailFailureCount.value} 个平台详情读取失败`;
  }
  return count ? `${count} 个当前配置操作` : '未配置业务操作模板';
});

const platformBusinessApiVerifiedCount = computed(() => {
  const total = platformBusinessApiEvidenceItems.value.length;
  const verified = platformBusinessApiVerifiedEvidenceItems.value.length;
  if (!platformStatuses.value.length) return '未读取';
  if (!total) return '0/0，不能证明订单/发货/退款 API 已接通';
  return `${verified}/${total} 已联调`;
});

const platformBusinessApiRequiredCoverageSummary = computed(() => {
  if (!platformStatuses.value.length) return '未读取';
  if (platformAuthorizationDetailFailureCount.value > 0) {
    return `${platformAuthorizationDetailFailureCount.value} 个平台详情读取失败`;
  }
  const missing = platformBusinessApiMissingRequiredOperationItems.value;
  if (!missing.length) return '必需操作已覆盖';
  return `缺 ${missing.length} 项：${formatPlatformBusinessApiMissingRequiredOperations(missing)}`;
});

const platformBusinessApiEvidenceSummary = computed(() => {
  const total = platformBusinessApiEvidenceItems.value.length;
  const verified = platformBusinessApiVerifiedEvidenceItems.value.length;
  const missingRequiredCount = platformBusinessApiMissingRequiredOperationItems.value.length;
  if (!platformStatuses.value.length) return '未读取';
  if (platformAuthorizationDetailFailureCount.value > 0) {
    return `${verified}/${total} 已联调，${platformAuthorizationDetailFailureCount.value} 个平台详情读取失败`;
  }
  if (missingRequiredCount > 0)
    return `${verified}/${total} 已联调，缺 ${missingRequiredCount} 项必需操作`;
  if (!total) return '0 个业务操作模板';
  if (verified === total && platformBusinessApiEvidenceGatePassed.value) {
    return `${verified}/${total} 当前配置已联调，严格门禁已验收`;
  }
  if (verified === total) return `${verified}/${total} 当前配置已联调，待严格门禁`;
  return `${verified}/${total} 当前配置已联调`;
});

const platformBusinessApiEvidenceGateCheck = computed(() =>
  fullReadinessResultFromCurrentSession.value
    ? getEvidenceStatusCheckFromFullReadiness('platform_business_api')
    : null
);

const platformBusinessApiEvidenceGatePassed = computed(() => {
  if (fullReadinessResult.value?.ok && fullReadinessResultFromCurrentSession.value) return true;
  return platformBusinessApiEvidenceGateCheck.value?.status === 'normal';
});

const platformBusinessApiEvidenceGateSummary = computed(() => {
  if (fullReadinessRunning.value) return '严格门禁检查中';
  if (platformBusinessApiEvidenceGatePassed.value) return '严格门禁已验收';
  const check = platformBusinessApiEvidenceGateCheck.value;
  if (check) return check.message || '严格门禁待验收';
  if (fullReadinessResultFromCurrentSession.value && fullReadinessResult.value) {
    return '生产证据不可读或输出未包含 platform_business_api';
  }
  return '待运行严格门禁';
});

const platformAdapterTone = computed<StatusTone>(() => {
  const total = platformBusinessApiEvidenceItems.value.length;
  const verified = platformBusinessApiVerifiedEvidenceItems.value.length;
  const missingRequiredCount = platformBusinessApiMissingRequiredOperationItems.value.length;
  if (!platformStatuses.value.length) return 'neutral';
  if (platformAuthorizationDetailFailureCount.value > 0) return 'orange';
  if (platformBusinessApiEvidenceGateCheck.value?.status === 'error') return 'red';
  if (missingRequiredCount > 0) return 'orange';
  if (!total) return 'orange';
  if (verified === total) return platformBusinessApiEvidenceGatePassed.value ? 'green' : 'orange';
  return 'orange';
});

const platformAdapterLabel = computed(() => {
  const total = platformBusinessApiEvidenceItems.value.length;
  const verified = platformBusinessApiVerifiedEvidenceItems.value.length;
  const missingRequiredCount = platformBusinessApiMissingRequiredOperationItems.value.length;
  if (!platformStatuses.value.length) return '读取中';
  if (platformAuthorizationDetailFailureCount.value > 0) return '部分读取失败';
  if (platformBusinessApiEvidenceGateCheck.value?.status === 'error') return '门禁失败';
  if (missingRequiredCount > 0) return '缺必需操作';
  if (!total) return '未配置模板';
  if (verified === total) {
    return platformBusinessApiEvidenceGatePassed.value ? '严格门禁已验收' : '详情已联调，待门禁';
  }
  if (verified > 0) return '部分已联调';
  return '待联调';
});

const platformOAuthRefreshEvidenceGateCheck = computed(() =>
  fullReadinessResultFromCurrentSession.value
    ? getEvidenceStatusCheckFromFullReadiness('platform_oauth_refresh')
    : null
);

const platformOAuthRefreshEvidencePassed = computed(() => {
  if (fullReadinessResult.value?.ok && fullReadinessResultFromCurrentSession.value) return true;
  return platformOAuthRefreshEvidenceGateCheck.value?.status === 'normal';
});

const platformOAuthRefreshEvidenceSummary = computed(() => {
  if (fullReadinessRunning.value) return '检查中';
  if (platformOAuthRefreshEvidencePassed.value) return '已验收';
  const check = platformOAuthRefreshEvidenceGateCheck.value;
  if (check) return check.message || '待验收';
  if (fullReadinessResultFromCurrentSession.value && fullReadinessResult.value) {
    return '生产证据不可读或输出未包含该项';
  }
  return '待运行严格门禁';
});

const runtimeReadyTone = computed<StatusTone>(() => {
  const workerReady =
    workerStatus.value?.status === 'normal' || workerStatus.value?.status === 'warning';
  const runtimeReady = runtimeDiagnostics.value?.status === 'normal';
  const actionReady = actionRuntimeDiagnostics.value?.status === 'normal';
  const balanceReady = balanceRuntimeDiagnostics.value?.status === 'normal';
  const gatewayReady = Boolean(
    gatewayStatus.value?.configured && gatewayStatus.value.availableNodeCount > 0
  );
  if (workerReady && runtimeReady && actionReady && balanceReady && gatewayReady) return 'green';
  if (
    workerStatus.value ||
    runtimeDiagnostics.value ||
    actionRuntimeDiagnostics.value ||
    balanceRuntimeDiagnostics.value ||
    gatewayStatus.value
  ) {
    return 'orange';
  }
  return 'neutral';
});

const runtimeReadyLabel = computed(() =>
  runtimeReadyTone.value === 'green' ? 'Worker 条件基本具备' : '仍需核对运行条件'
);

const productionSettingItems = computed<ProductionSettingItem[]>(() => [
  buildReleaseModeSetting(),
  buildAppleWebWorkerSetting(),
  buildAppleExitSetting(),
  buildAppleGatewaySetting(),
  buildAppleActionWorkerSetting(),
  buildAppleBalanceWorkerSetting(),
  buildPlatformOAuthRefreshSetting(),
  buildPlatformBusinessApiSetting(),
  buildCurrentEvidenceSetting(),
  buildSmokeInputSetting()
]);

const firstBlockingProductionSetting = computed(() => {
  const realExecutionBlockers = productionSettingItems.value.filter(
    (item) => item.key !== 'release-mode'
  );
  return (
    realExecutionBlockers.find((item) => item.tone === 'red') ??
    realExecutionBlockers.find((item) => item.tone === 'orange') ??
    productionSettingItems.value.find((item) => item.tone === 'red') ??
    productionSettingItems.value.find((item) => item.tone === 'orange')
  );
});

const productionSettingsTone = computed<StatusTone>(() => {
  if (
    !runtimeDiagnostics.value &&
    !actionRuntimeDiagnostics.value &&
    !balanceRuntimeDiagnostics.value
  ) {
    return 'neutral';
  }
  return productionSettingItems.value.every((item) => item.tone === 'green') ? 'green' : 'orange';
});

const productionSettingsLabel = computed(() =>
  productionSettingsTone.value === 'green' ? '全自动前置已具备' : '仍有未完成配置'
);

const gatewaySubscriptionVisibilityTone = computed<StatusTone>(() => {
  const status = gatewayStatus.value;
  if (!status) return 'neutral';
  if (!status.configured) return 'orange';
  if (status.availableNodeCount <= 0) return 'red';
  return 'green';
});

const gatewaySubscriptionVisibilityLabel = computed(() => {
  const status = gatewayStatus.value;
  if (!status) return '等待读取';
  if (!status.configured) return '未保存订阅';
  if (status.availableNodeCount <= 0) return '订阅已保存但不可用';
  return '订阅已读取';
});

const gatewaySubscriptionVisibilityText = computed(() => {
  const status = gatewayStatus.value;
  if (!status) return '等待读取 Apple 节点订阅';
  if (!status.configured) return '后台还没有读到已保存的 Apple 节点订阅';
  const source = status.subscriptionUrlMasked ?? status.subscriptionHost ?? '订阅已保存';
  return `${source}；节点 ${status.availableNodeCount}/${status.nodeCount} 可用；保存 ${formatDate(
    status.updatedAt
  )}`;
});

const gatewaySubscriptionBoundaryText = computed(() => {
  const status = gatewayStatus.value;
  if (!status) return '刷新后会显示脱敏订阅、保存时间、同步时间和节点数量。';
  if (!status.configured) {
    return '未保存订阅时，状态检测会等待 Apple 官网 Worker 或转人工，不会伪造正常。';
  }
  if (status.availableNodeCount <= 0) {
    return `订阅已保存，但同步状态是 ${status.lastSyncStatus ?? '-'}；${
      status.lastSyncError ? `失败原因：${status.lastSyncError}；` : ''
    }没有可用节点时不能当作 Apple 官网 Worker 可用。`;
  }
  return `订阅已保存并同步出可用节点；这只证明出口候选存在，仍不能当作 Apple 官网 Worker 可用，必须继续取得当前 Worker 指纹下的 Apple 官网页面成功证据。`;
});

const gatewaySubscriptionMaskedUrlText = computed(() => {
  const status = gatewayStatus.value;
  if (!status) return '等待读取';
  if (!status.configured) return '未保存订阅';
  return status.subscriptionUrlMasked ?? status.subscriptionHost ?? '已保存但未返回脱敏 URL';
});

const gatewaySubscriptionQueryText = computed(() => {
  const status = gatewayStatus.value;
  if (!status) return '等待读取';
  if (!status.configured) return '未保存订阅';
  const keys = getMaskedUrlQueryKeys(status.subscriptionUrlMasked);
  if (!keys.length) return '未读取到查询参数';
  return `${keys.join('、')} 已脱敏保存`;
});

const gatewaySubscriptionSyncText = computed(() => {
  const status = gatewayStatus.value;
  if (!status) return '等待读取';
  if (!status.configured) return '未保存订阅';
  const syncStatus = status.lastSyncStatus ?? '未同步';
  const syncedAt = formatDate(status.lastSyncedAt);
  const error = status.lastSyncError ? `；失败原因：${status.lastSyncError}` : '';
  return `${syncStatus} / ${syncedAt}${error}`;
});

const primaryProductionBlocker = computed(() => {
  const blocker = firstBlockingProductionSetting.value;
  if (!blocker) return '当前设置卡片均显示已满足';
  return `${blocker.label}：${blocker.statusLabel}`;
});

const primaryProductionBlockerTone = computed<StatusTone>(() =>
  firstBlockingProductionSetting.value ? firstBlockingProductionSetting.value.tone : 'green'
);

const primaryProductionBlockerLabel = computed(() =>
  firstBlockingProductionSetting.value ? '待处理' : '前置满足'
);

const primaryProductionNextStep = computed(() => {
  const blocker = firstBlockingProductionSetting.value;
  if (!blocker) {
    return '前置配置和当前证据已满足；仍必须重新运行严格门禁，不能拿旧页面状态直接宣称全自动生产可用。';
  }
  return blocker.hint;
});

const primaryProductionCommand = computed(() => {
  const blocker = firstBlockingProductionSetting.value;
  if (!blocker) return 'npm run automation:full-ready';
  if (blocker.key === 'release-mode') return 'npm run prod:env:set-mode -- --mode=full_auto';
  if (blocker.key === 'apple-web-worker' || blocker.key === 'apple-exit') {
    return 'npm run apple-web:runtime-check -- --strict --apple-login-page';
  }
  if (blocker.key === 'apple-gateway') return '后台 运维监控 -> Apple 节点 -> 同步节点';
  if (blocker.key === 'apple-action-worker')
    return 'npm run apple-action:contract-check -- --strict';
  if (blocker.key === 'apple-balance-worker') {
    return 'npm run apple-balance:contract-check -- --strict';
  }
  if (blocker.key === 'platform-oauth-refresh-evidence') {
    return 'npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json';
  }
  if (blocker.key === 'platform-business-api-evidence') {
    return 'npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json && npm run automation:evidence-status:strict';
  }
  if (blocker.key === 'smoke-input-dir') {
    return 'npm run automation:full-ready';
  }
  return 'npm run automation:evidence-status:strict';
});

const fullReadinessCommand = computed(() => {
  const result = fullReadinessResult.value;
  if (!result) return 'npm run automation:full-ready';
  return [result.command, ...result.args].join(' ');
});

const fullReadinessResultTone = computed<StatusTone>(() => {
  const result = fullReadinessResult.value;
  if (!result) return 'neutral';
  if (!result.ok) return 'red';
  return fullReadinessResultFromCurrentSession.value ? 'green' : 'orange';
});

const fullReadinessResultStatusLabel = computed(() => {
  const result = fullReadinessResult.value;
  if (!result) return '未运行';
  if (!result.ok) return '未通过';
  return fullReadinessResultFromCurrentSession.value ? '本次通过' : '24小时内上次通过';
});

const fullReadinessFailedSections = computed(() => fullReadinessResult.value?.failedSections ?? []);
const fullReadinessNextActions = computed(() => fullReadinessResult.value?.nextActions ?? []);
const fullReadinessRepairSteps = computed(() => fullReadinessResult.value?.repairSteps ?? []);
const fullReadinessEvidenceChecks = computed(
  () => fullReadinessResult.value?.automationEvidenceChecks ?? []
);
const fullReadinessProductionDatabaseChecks = computed(
  () => fullReadinessResult.value?.productionDatabaseChecks ?? []
);
const fullReadinessAppleWebRuntimeChecks = computed(
  () => fullReadinessResult.value?.appleWebRuntimeChecks ?? []
);
const fullReadinessSmokeInputFillPlan = computed(
  () => smokeInputPlanResult.value?.fillPlan ?? fullReadinessResult.value?.smokeInputFillPlan ?? []
);
const fullReadinessSmokeInputChecks = computed(
  () => smokeInputCheckResult.value?.checks ?? fullReadinessResult.value?.smokeInputChecks ?? []
);

function getEvidenceStatusCheckFromFullReadiness(key: string) {
  const structuredCheck = fullReadinessResult.value?.automationEvidenceChecks?.find(
    (item) => item.key === key
  );
  if (structuredCheck) return structuredCheck;
  const output = fullReadinessResult.value?.outputTail ?? '';
  const prefix = `- ${key}:`;
  const line = output.split(/\r?\n/).find((item) => item.startsWith(prefix));
  if (!line) return null;
  const match = line.match(new RegExp(`^- ${key}: ([a-z_]+) \\| (.*)$`));
  if (!match) return null;
  return {
    status: match[1],
    message: match[2]
  };
}

onMounted(() => {
  fullReadinessResult.value = loadLastFullAutomationReadinessResult();
  fullReadinessResultFromCurrentSession.value = false;
  scrollToCurrentSettingsIfRequested();
  void loadRuntimeStatus();
});

onActivated(() => {
  if (!activatedOnce.value) {
    activatedOnce.value = true;
    return;
  }
  void loadRuntimeStatus({ background: true });
  scrollToCurrentSettingsIfRequested();
});

watch(
  () => route.hash,
  () => scrollToCurrentSettingsIfRequested()
);

onBeforeUnmount(() => {
  clearCurrentSettingsHighlightTimer();
});

usePageRefresh(
  (options) =>
    loadRuntimeStatus({
      background: options.background,
      force: options.force ?? true
    }),
  { label: '真实能力矩阵' }
);

function scrollToCurrentSettingsIfRequested() {
  if (route.hash !== CURRENT_SETTINGS_HASH) return;
  void nextTick(() => {
    const target = document.getElementById('current-settings');
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (target instanceof HTMLElement) {
      target.focus({ preventScroll: true });
    }
    currentSettingsHighlighted.value = true;
    clearCurrentSettingsHighlightTimer();
    currentSettingsHighlightTimer = setTimeout(() => {
      currentSettingsHighlighted.value = false;
      currentSettingsHighlightTimer = null;
    }, 1800);
  });
}

function clearCurrentSettingsHighlightTimer() {
  if (!currentSettingsHighlightTimer) return;
  clearTimeout(currentSettingsHighlightTimer);
  currentSettingsHighlightTimer = null;
}

async function loadRuntimeStatus(options: LoadOptions = {}) {
  if (!options.background) {
    loading.value = true;
  }
  loadError.value = '';
  const errorMessages: string[] = [];
  try {
    const [
      workerResult,
      runtimeResult,
      actionRuntimeResult,
      balanceRuntimeResult,
      gatewayResult,
      platformResult
    ] = await Promise.allSettled([
      opsApi.automationWorkers(),
      opsApi.appleWebRuntime(),
      opsApi.appleActionRuntime(),
      opsApi.appleBalanceRuntime(),
      opsApi.appleWebGateways(),
      opsApi.platforms()
    ]);

    if (workerResult.status === 'fulfilled') {
      workerStatus.value = workerResult.value;
    } else {
      workerStatus.value = null;
      errorMessages.push(formatRuntimeLoadFailure('自动化 Worker', workerResult.reason));
    }

    if (runtimeResult.status === 'fulfilled') {
      runtimeDiagnostics.value = runtimeResult.value;
    } else {
      runtimeDiagnostics.value = null;
      errorMessages.push(formatRuntimeLoadFailure('Apple 官网运行时', runtimeResult.reason));
    }

    if (actionRuntimeResult.status === 'fulfilled') {
      actionRuntimeDiagnostics.value = actionRuntimeResult.value;
    } else {
      actionRuntimeDiagnostics.value = null;
      errorMessages.push(formatRuntimeLoadFailure('Apple 动作执行器', actionRuntimeResult.reason));
    }

    if (balanceRuntimeResult.status === 'fulfilled') {
      balanceRuntimeDiagnostics.value = balanceRuntimeResult.value;
    } else {
      balanceRuntimeDiagnostics.value = null;
      errorMessages.push(formatRuntimeLoadFailure('Apple 余额执行器', balanceRuntimeResult.reason));
    }

    if (gatewayResult.status === 'fulfilled') {
      gatewayStatus.value = gatewayResult.value;
    } else {
      gatewayStatus.value = null;
      errorMessages.push(formatRuntimeLoadFailure('Apple 出口节点', gatewayResult.reason));
    }

    if (platformResult.status === 'fulfilled') {
      platformStatuses.value = platformResult.value.items;
      platformAuthorizationDetails.value = await loadPlatformAuthorizationDetails(
        platformResult.value.items
      );
      if (platformAuthorizationDetailFailureCount.value > 0) {
        errorMessages.push(
          `平台授权详情：${platformAuthorizationDetailFailureCount.value} 个平台详情读取失败`
        );
      }
    } else {
      platformStatuses.value = [];
      platformAuthorizationDetails.value = [];
      platformAuthorizationDetailFailureCount.value = 0;
      errorMessages.push(formatRuntimeLoadFailure('平台接口状态', platformResult.reason));
    }

    if (errorMessages.length) {
      loadError.value = `部分运行状态加载失败：${errorMessages.join('；')}`;
    }
  } catch (error) {
    loadError.value = getApiErrorMessage(error) || '真实能力运行状态加载失败';
  } finally {
    loading.value = false;
  }
}

async function loadPlatformAuthorizationDetails(platforms: PlatformInterfaceStatus[]) {
  const platformsWithConfig = platforms.filter((item) =>
    ['configured', 'expiring'].includes(item.authorizationStatus)
  );
  const results = await Promise.allSettled(
    platformsWithConfig.map((item) => opsApi.platformAuthorization(item.platform))
  );
  platformAuthorizationDetailFailureCount.value = results.filter(
    (result) => result.status === 'rejected'
  ).length;
  return results
    .filter((result): result is PromiseFulfilledResult<PlatformAuthorizationConfig> => {
      return result.status === 'fulfilled';
    })
    .map((result) => result.value);
}

function formatRuntimeLoadFailure(label: string, reason: unknown) {
  return `${label}：${getApiErrorMessage(reason) || '接口读取失败'}`;
}

async function runFullAutomationReadiness() {
  if (fullReadinessRunning.value || smokeInputPlanRunning.value || smokeInputCheckRunning.value) {
    return;
  }
  fullReadinessRunning.value = true;
  try {
    const result = await opsApi.runFullAutomationReadiness();
    fullReadinessResult.value = result;
    smokeInputPlanResult.value = null;
    smokeInputCheckResult.value = null;
    fullReadinessResultFromCurrentSession.value = true;
    saveLastFullAutomationReadinessResult(result);
    if (result.ok) {
      ElMessage.success('全自动严格门禁已通过');
    } else {
      ElMessage.warning('全自动严格门禁未通过，请查看结果输出');
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '运行全自动严格门禁失败');
  } finally {
    fullReadinessRunning.value = false;
  }
}

async function initializeSmokeInputTemplates() {
  if (
    smokeInputInitRunning.value ||
    fullReadinessRunning.value ||
    smokeInputPlanRunning.value ||
    smokeInputCheckRunning.value
  ) {
    return;
  }
  smokeInputInitRunning.value = true;
  try {
    const result = await opsApi.initializeFullAutomationSmokeInputs();
    showSmokeInputInitMessage(result);
    if (result.ok) {
      await runFullAutomationReadiness();
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '初始化 Smoke 输入模板失败');
  } finally {
    smokeInputInitRunning.value = false;
  }
}

async function runSmokeInputFillPlan() {
  if (smokeInputPlanRunning.value || fullReadinessRunning.value || smokeInputInitRunning.value) {
    return;
  }
  smokeInputPlanRunning.value = true;
  try {
    const result = await opsApi.runFullAutomationSmokeInputsPlan();
    smokeInputPlanResult.value = result;
    smokeInputCheckResult.value = null;
    if (result.ok) {
      ElMessage.success('Smoke 填写计划未发现占位或缺失；仍需继续跑预检和真实 smoke');
    } else {
      ElMessage.warning('Smoke 填写计划仍有待填真实值，请查看缺失或占位字段');
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '生成 Smoke 填写计划失败');
  } finally {
    smokeInputPlanRunning.value = false;
  }
}

async function runSmokeInputPreflight() {
  if (
    smokeInputCheckRunning.value ||
    fullReadinessRunning.value ||
    smokeInputInitRunning.value ||
    smokeInputPlanRunning.value
  ) {
    return;
  }
  smokeInputCheckRunning.value = true;
  try {
    const result = await opsApi.runFullAutomationSmokeInputsCheck();
    smokeInputCheckResult.value = result;
    smokeInputPlanResult.value = null;
    if (result.ok) {
      ElMessage.success('Smoke 输入预检通过；仍需继续跑真实 smoke 和生产库证据门禁');
    } else {
      ElMessage.warning('Smoke 输入预检未通过，请查看缺失或占位项');
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '运行 Smoke 输入预检失败');
  } finally {
    smokeInputCheckRunning.value = false;
  }
}

function showSmokeInputInitMessage(result: FullAutomationSmokeInputsInitResult) {
  const createdCount = result.results.filter((item) =>
    ['created', 'overwritten'].includes(item.status)
  ).length;
  const skippedCount = result.results.filter((item) => item.status === 'skipped').length;
  const errorCount = result.results.filter((item) => item.status === 'error').length;
  const summary = `创建 ${createdCount} 项，已存在 ${skippedCount} 项，失败 ${errorCount} 项`;
  if (!result.ok) {
    ElMessage.error(`Smoke 模板初始化失败：${summary}`);
    return;
  }
  ElMessage.warning(`Smoke 模板已初始化：${summary}；仍必须填真实值并跑真实 smoke`);
}

function goOpsMonitor() {
  void router.push('/system/ops-monitor');
}

function goAppleAutomation() {
  void router.push('/apple/automation');
}

function getRepairStepTone(status: string): StatusTone {
  if (status === 'OK') return 'green';
  if (status === 'FIX') return 'red';
  if (status === 'RUN') return 'blue';
  if (status === 'WAIT') return 'orange';
  return 'neutral';
}

function getEvidenceCheckTone(status: string): StatusTone {
  if (status === 'normal') return 'green';
  if (status === 'warning') return 'orange';
  if (status === 'error' || status === 'critical') return 'red';
  return 'neutral';
}

function getSmokeInputFillPlanTone(status: string): StatusTone {
  if (status === 'filled_candidate') return 'green';
  if (status === 'missing' || status === 'invalid_json') return 'red';
  return 'orange';
}

function getSmokeInputFillPlanLabel(status: string) {
  if (status === 'filled_candidate') return '候选已填';
  if (status === 'missing') return '缺文件';
  if (status === 'invalid_json') return 'JSON 错误';
  if (status === 'needs_real_values') return '待填真实值';
  return status;
}

function getSmokeInputFillPlanSummary(
  item: NonNullable<FullAutomationReadinessRunResult['smokeInputFillPlan']>[number]
) {
  const placeholderCount = item.placeholderPaths?.length ?? 0;
  const missingCount = item.missingRequiredPaths?.length ?? 0;
  const warningCount = item.fullAutoWarnings?.length ?? 0;
  const parts = [
    placeholderCount ? `${placeholderCount} 个占位` : '',
    missingCount ? `${missingCount} 个必填缺失` : '',
    warningCount ? `${warningCount} 个 full_auto 提醒` : ''
  ].filter(Boolean);
  return parts.length ? parts.join('，') : '未发现占位或缺失字段，仍需继续跑预检和真实 smoke';
}

function formatAutomationEnvSummary(
  result?: {
    envPrecedence?: string | null;
    envFiles?: Array<{
      path: string;
      exists: boolean;
      keyCount: number;
      appliedCount: number;
      preservedInheritedCount: number;
    }>;
  } | null
) {
  if (!result) return '';
  const parts = [];
  if (result.envPrecedence) parts.push(result.envPrecedence);
  const files = result.envFiles ?? [];
  if (files.length) {
    parts.push(
      files
        .map((item) => {
          const status = item.exists ? `${item.appliedCount}/${item.keyCount} applied` : 'missing';
          const preserved = item.preservedInheritedCount
            ? `, ${item.preservedInheritedCount} inherited`
            : '';
          return `${item.path}: ${status}${preserved}`;
        })
        .join(' / ')
    );
  }
  return parts.join('；');
}

function getCapabilityStatusLabel(status: CapabilityStatus) {
  return statusOptions.find((option) => option.value === status)?.label ?? status;
}

function getCapabilityTone(status: CapabilityStatus): StatusTone {
  if (status === 'real') return 'green';
  if (status === 'partial') return 'blue';
  if (status === 'semi_auto') return 'blue';
  if (status === 'snapshot') return 'cyan';
  if (status === 'manual') return 'purple';
  if (status === 'pending') return 'orange';
  return 'orange';
}

function formatRuntimeCheck(key: string) {
  const check = runtimeDiagnostics.value?.checks.find((item) => item.key === key);
  return check ? `${getOpsStatusLabel(check.status)}：${check.message}` : '-';
}

function formatAppleWebWorkerConfigFingerprint() {
  const fingerprint = runtimeDiagnostics.value?.config.workerConfigFingerprint;
  if (!fingerprint) return '未生成当前指纹';
  const evidence = runtimeDiagnostics.value?.config.productionVerification;
  const tail = fingerprint.slice(-8);
  if (evidence?.verified && evidence.workerConfigFingerprint === fingerprint) {
    return `当前 ${tail}，已验收`;
  }
  return `当前 ${tail}，待验收`;
}

function formatActionRuntimeCheck(key: string) {
  const check = actionRuntimeDiagnostics.value?.checks.find((item) => item.key === key);
  return check ? `${getOpsStatusLabel(check.status)}：${check.message}` : '-';
}

function formatActionTaskProductionEvidence() {
  const evidenceItems =
    actionRuntimeDiagnostics.value?.config.productionVerificationByTaskType ?? [];
  if (!evidenceItems.length) return '-';
  const verifiedCount = evidenceItems.filter((item) => item.verified).length;
  const details = evidenceItems
    .map(
      (item) => `${formatAppleActionTaskType(item.taskType)} ${item.verified ? '已验收' : '待验收'}`
    )
    .join(' · ');
  const scope = actionRuntimeDiagnostics.value?.config.workerConfigFingerprint
    ? '当前执行器配置'
    : '未配置执行器';
  return `${verifiedCount}/${evidenceItems.length}（${scope}）：${details}`;
}

function formatAppleActionTaskType(taskType: string) {
  return (
    {
      topup: '充值',
      cancel_subscription: '取消订阅',
      change_phone: '改手机号',
      change_security: '改密保',
      check_renewal: '续费检查'
    }[taskType] ?? taskType
  );
}

function formatBalanceRuntimeCheck(key: string) {
  const check = balanceRuntimeDiagnostics.value?.checks.find((item) => item.key === key);
  return check ? `${getOpsStatusLabel(check.status)}：${check.message}` : '-';
}

function formatBalanceWorkerConfigFingerprint() {
  const fingerprint = balanceRuntimeDiagnostics.value?.config.workerConfigFingerprint;
  if (!fingerprint) return '未配置当前执行器';
  const evidence = balanceRuntimeDiagnostics.value?.config.productionVerification;
  const tail = fingerprint.slice(-8);
  if (evidence?.verified && evidence.workerConfigFingerprint === fingerprint) {
    return `当前 ${tail}，已验收`;
  }
  return `当前 ${tail}，待验收`;
}

function getOpsStatusLabel(status: string) {
  if (status === 'normal') return '正常';
  if (status === 'warning') return '需核对';
  if (status === 'error') return '异常';
  if (status === 'critical') return '严重';
  return '未知';
}

function getSummaryHint(status: CapabilityStatus) {
  if (status === 'real') return '已有执行器或真实 API 结果';
  if (status === 'partial') return '部分环节真执行，业务 API 未全接通';
  if (status === 'semi_auto') return '系统生成内容，人工确认';
  if (status === 'snapshot') return '只读系统已有记录';
  if (status === 'manual') return '人工记录，不代表自动成功';
  if (status === 'pending') return '明确禁用或保留历史展示';
  return '需要 Adapter 或 Worker 补齐';
}

function formatCountryCode(value?: string | null) {
  if (!value) return '-';
  return value.toUpperCase();
}

function formatDate(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleString();
}

function getMaskedUrlQueryKeys(value?: string | null) {
  if (!value) return [];
  try {
    const url = new URL(value);
    return Array.from(new Set(Array.from(url.searchParams.keys()).filter(Boolean)));
  } catch {
    return [];
  }
}

function buildReleaseModeSetting(): ProductionSettingItem {
  const releaseMode = runtimeDiagnostics.value?.config.releaseMode;
  if (!releaseMode) {
    return {
      key: 'release-mode',
      label: '发布模式',
      value: 'FIRST_RELEASE_MODE 未读取',
      statusLabel: '未读取',
      hint: '刷新后会显示当前后端进程读取到的发布模式。',
      tone: 'neutral'
    };
  }
  return {
    key: 'release-mode',
    label: '发布模式',
    value: `FIRST_RELEASE_MODE=${releaseMode}`,
    statusLabel: releaseMode === 'full_auto' ? 'full_auto' : 'semi_auto',
    hint:
      releaseMode === 'full_auto'
        ? '当前按全自动生产门禁解释 Apple / 平台证据，仍必须通过最终严格门禁。'
        : '当前只能按半自动运营，不能宣称 unattended full automation。',
    tone: releaseMode === 'full_auto' ? 'green' : 'orange'
  };
}

function buildAppleWebWorkerSetting(): ProductionSettingItem {
  const diagnostics = runtimeDiagnostics.value;
  if (!diagnostics) {
    return {
      key: 'apple-web-worker',
      label: '官网 Worker 开关',
      value: 'Apple 官网 Worker 消费声明未读取',
      statusLabel: '未读取',
      hint: '刷新后会显示当前进程或专用 Worker 是否消费 Apple 官网检查任务。',
      tone: 'neutral'
    };
  }
  const workerCheck = diagnostics.checks.find((item) => item.key === 'worker_enabled');
  const hasWorkerConsumerError = workerCheck?.status === 'error';
  const consumerMode = hasWorkerConsumerError
    ? '配置异常'
    : diagnostics.currentProcessConsumesTasks
      ? diagnostics.processRole === 'dedicated_worker'
        ? '专用 Worker 进程消费'
        : '当前进程消费'
      : diagnostics.dedicatedWorkerEnabled
        ? '专用 Worker 消费'
        : '未声明消费者';
  return {
    key: 'apple-web-worker',
    label: '官网 Worker 开关',
    value: `APPLE_WEB_CHECK_WORKER_ENABLED=${diagnostics.workerEnabled ? 'true' : 'false'} / APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=${diagnostics.dedicatedWorkerEnabled ? 'true' : 'false'} / role=${diagnostics.processRole}`,
    statusLabel: consumerMode,
    hint: hasWorkerConsumerError
      ? (workerCheck?.message ?? 'Apple 官网 Worker 消费声明存在异常，请先修正环境变量。')
      : diagnostics.workerConsumerConfigured
        ? '已声明 Apple 官网检查任务消费者；生产可用仍要看当前指纹下的官网成功证据。'
        : '未声明当前进程或专用 Worker 消费官网检查任务，检测会等待 Worker 或转人工，不会伪造状态检测正常。',
    tone: hasWorkerConsumerError ? 'red' : diagnostics.workerConsumerConfigured ? 'green' : 'orange'
  };
}

function buildAppleExitSetting(): ProductionSettingItem {
  const config = runtimeDiagnostics.value?.config;
  if (!config) {
    return {
      key: 'apple-exit',
      label: 'Apple 出口配置',
      value: '代理 / sing-box / 兜底国家未读取',
      statusLabel: '未读取',
      hint: '刷新后会显示当前进程读取到的 Apple 出口配置。',
      tone: 'neutral'
    };
  }
  const parts = [
    config.proxyConfigured
      ? `APPLE_WEB_CHECK_PROXY_SERVER=${config.proxyServerMasked ?? '已配置'}`
      : 'APPLE_WEB_CHECK_PROXY_SERVER=未配置',
    config.singBoxApiConfigured
      ? `APPLE_WEB_CHECK_SING_BOX_API_URL=${config.singBoxApiUrlMasked ?? '已配置'}${
          config.singBoxApiReachable ? '（sing-box API 已连通）' : '（sing-box API 不可达）'
        }`
      : 'APPLE_WEB_CHECK_SING_BOX_API_URL=未配置',
    config.fallbackGatewayRegions.length
      ? `APPLE_WEB_CHECK_GATEWAY_REGIONS=${config.fallbackGatewayRegions.join(',')}`
      : 'APPLE_WEB_CHECK_GATEWAY_REGIONS=未配置'
  ];
  const singBoxReady = !config.singBoxApiConfigured || Boolean(config.singBoxApiReachable);
  const hasManagedExit =
    singBoxReady &&
    (config.proxyConfigured ||
      (config.singBoxApiConfigured && Boolean(config.singBoxApiReachable)));
  const hasGatewayRegions = config.fallbackGatewayRegions.length > 0;
  const ready = hasManagedExit && hasGatewayRegions;
  return {
    key: 'apple-exit',
    label: 'Apple 出口配置',
    value: parts.join(' / '),
    statusLabel: ready ? '满足门禁前置' : '待配置',
    hint: ready
      ? '已满足 full_auto 环境层要求的可控出口和出口国家声明；仍需用测试账号完成 Apple 登录、验证码接力和页面识别联调。'
      : 'full_auto 要求 APPLE_WEB_CHECK_PROXY_SERVER 或 APPLE_WEB_CHECK_SING_BOX_API_URL，并声明 APPLE_WEB_CHECK_GATEWAY_REGIONS；缺任一项都不能当成生产出口已就绪。',
    tone: ready ? 'green' : 'orange'
  };
}

function buildAppleGatewaySetting(): ProductionSettingItem {
  const status = gatewayStatus.value;
  if (!status) {
    return {
      key: 'apple-gateway',
      label: 'Apple 节点订阅',
      value: '节点状态未读取',
      statusLabel: '未读取',
      hint: '刷新后会显示 Apple 出口节点订阅和同步状态。',
      tone: 'neutral'
    };
  }
  const value = status.configured
    ? `${status.availableNodeCount}/${status.nodeCount} 可用，订阅 ${
        status.subscriptionUrlMasked ?? status.subscriptionHost ?? '已保存'
      }`
    : '未保存节点订阅';
  return {
    key: 'apple-gateway',
    label: 'Apple 节点订阅',
    value,
    statusLabel:
      status.availableNodeCount > 0 ? '有可用节点' : status.configured ? '无可用节点' : '未配置',
    hint: status.configured
      ? `来源：${status.subscriptionHost ?? '-'}；保存：${formatDate(
          status.updatedAt
        )}；最近同步：${formatDate(status.lastSyncedAt)}；同步状态：${
          status.lastSyncStatus ?? '-'
        }。有订阅或节点仍不能当作 Apple 官网 Worker 可用，必须继续取得官网页面证据。`
      : '没有 Apple 节点订阅时，只能依赖环境变量兜底或转人工。',
    tone: status.availableNodeCount > 0 ? 'green' : 'orange'
  };
}

function buildAppleActionWorkerSetting(): ProductionSettingItem {
  const diagnostics = actionRuntimeDiagnostics.value;
  if (!diagnostics) {
    return {
      key: 'apple-action-worker',
      label: 'Apple 动作执行器',
      value: 'APPLE_ACTION_WORKER_COMMAND 未读取',
      statusLabel: '未读取',
      hint: '刷新后会显示高风险动作执行器是否配置。',
      tone: 'neutral'
    };
  }
  const productionVerified = diagnostics.config.productionVerification.verified;
  const argsOk = diagnostics.config.argsParseOk;
  const statusLabel = productionVerified
    ? '证据齐全'
    : diagnostics.workerConfigured && argsOk
      ? diagnostics.config.usingBuiltInDefault
        ? '内置默认待验收'
        : '已配置待验收'
      : diagnostics.workerConfigured
        ? '配置异常'
        : diagnostics.config.disabledByEnv
          ? '已禁用'
          : '未配置';
  return {
    key: 'apple-action-worker',
    label: 'Apple 动作执行器',
    value: diagnostics.config.usingBuiltInDefault
      ? 'APPLE_ACTION_WORKER_COMMAND=内置默认已启用'
      : `APPLE_ACTION_WORKER_COMMAND=${diagnostics.workerConfigured ? '已配置' : '未配置'}`,
    statusLabel,
    hint: productionVerified
      ? `当前执行器配置已有 5/5 Apple 页面动作成功证据；${formatActionTaskProductionEvidence()}`
      : diagnostics.workerConfigured
        ? `${diagnostics.config.usingBuiltInDefault ? '内置默认动作 Worker 起点已启用' : '动作 Worker 已配置'}，参数 ${
            argsOk ? '可解析' : '解析失败'
          }；入口存在不代表 Apple 页面动作已验收，还必须通过 apple-action:contract-check -- --strict，并补齐当前配置指纹下的 5 类真实 Apple 页面成功证据；${formatActionTaskProductionEvidence()}`
        : diagnostics.config.disabledByEnv
          ? '动作 Worker 已被 APPLE_ACTION_WORKER_DISABLED 显式关闭，高风险动作会转人工，不会伪造执行成功。'
          : '未启用动作 Worker 消费入口，高风险动作只会进入人工核实流程，不会伪造执行成功。',
    tone: productionVerified ? 'green' : diagnostics.workerConfigured && !argsOk ? 'red' : 'orange'
  };
}

function buildAppleBalanceWorkerSetting(): ProductionSettingItem {
  const diagnostics = balanceRuntimeDiagnostics.value;
  if (!diagnostics) {
    return {
      key: 'apple-balance-worker',
      label: 'Apple 余额执行器',
      value: 'APPLE_BALANCE_WORKER_COMMAND 未读取',
      statusLabel: '未读取',
      hint: '刷新后会显示余额执行器是否配置。',
      tone: 'neutral'
    };
  }
  const productionVerified = diagnostics.config.productionVerification.verified;
  const argsOk = diagnostics.config.argsParseOk;
  const statusLabel = productionVerified
    ? '证据齐全'
    : diagnostics.workerConfigured && argsOk
      ? diagnostics.config.usingBuiltInDefault
        ? '内置默认待验收'
        : '已配置待验收'
      : diagnostics.workerConfigured
        ? '配置异常'
        : diagnostics.config.disabledByEnv
          ? '已禁用'
          : '未配置';
  return {
    key: 'apple-balance-worker',
    label: 'Apple 余额执行器',
    value: diagnostics.config.usingBuiltInDefault
      ? 'APPLE_BALANCE_WORKER_COMMAND=内置默认已启用'
      : `APPLE_BALANCE_WORKER_COMMAND=${diagnostics.workerConfigured ? '已配置' : '未配置'}`,
    statusLabel,
    hint: productionVerified
      ? `当前余额执行器配置已有 Apple 官网余额成功证据；${formatBalanceWorkerConfigFingerprint()}`
      : diagnostics.workerConfigured
        ? `${diagnostics.config.usingBuiltInDefault ? '内置默认余额 Worker 起点已启用' : '余额 Worker 已配置'}，参数 ${
            argsOk ? '可解析' : '解析失败'
          }；入口存在不代表 Apple 官网实时余额已验收，还必须通过 apple-balance:contract-check -- --strict，并取得当前配置指纹下的 Apple 官网余额成功证据；${formatBalanceWorkerConfigFingerprint()}`
        : diagnostics.config.disabledByEnv
          ? '余额 Worker 已被 APPLE_BALANCE_WORKER_DISABLED 显式关闭，余额查询只保留系统快照参考并转人工。'
          : '未启用余额 Worker 消费入口，只能展示系统余额快照参考并等待人工核实，不会冒充 Apple 官网实时余额。',
    tone: productionVerified ? 'green' : diagnostics.workerConfigured && !argsOk ? 'red' : 'orange'
  };
}

function buildPlatformOAuthRefreshSetting(): ProductionSettingItem {
  const check = platformOAuthRefreshEvidenceGateCheck.value;
  if (fullReadinessRunning.value) {
    return {
      key: 'platform-oauth-refresh-evidence',
      label: '平台 OAuth refresh 证据',
      value: '严格门禁检查中',
      statusLabel: '检查中',
      hint: '正在读取 automation:full-ready 输出，只有 platform_oauth_refresh 证据为 normal 才算当前 refresh token endpoint 已真实验收。',
      tone: 'neutral'
    };
  }
  if (platformOAuthRefreshEvidencePassed.value) {
    return {
      key: 'platform-oauth-refresh-evidence',
      label: '平台 OAuth refresh 证据',
      value: '当前配置 refresh 证据已验收',
      statusLabel: '证据齐全',
      hint: '只认本次严格门禁通过，或本次输出中的 platform_oauth_refresh: normal；保存授权配置、oauth_start、oauth_callback 或旧日志都不能冒充 refresh 成功。',
      tone: 'green'
    };
  }
  if (check) {
    return {
      key: 'platform-oauth-refresh-evidence',
      label: '平台 OAuth refresh 证据',
      value: platformOAuthRefreshEvidenceSummary.value,
      statusLabel: check.status === 'error' ? '证据失败' : '证据待验收',
      hint: '需要用真实平台 token endpoint 跑 platform-oauth-refresh:smoke，并从能读取生产库的环境通过 automation:evidence-status:strict；requestCount=0、externalRequestSent=false、旧指纹或过期 token 都不算。',
      tone: check.status === 'error' ? 'red' : 'orange'
    };
  }
  return {
    key: 'platform-oauth-refresh-evidence',
    label: '平台 OAuth refresh 证据',
    value: platformOAuthRefreshEvidenceSummary.value,
    statusLabel: '待验收',
    hint: '当前页面还没有本次严格门禁里的 platform_oauth_refresh 证据；先运行严格门禁，或在生产等效环境跑 platform-oauth-refresh:smoke 后再跑 automation:evidence-status:strict。',
    tone: 'orange'
  };
}

function buildPlatformBusinessApiSetting(): ProductionSettingItem {
  const total = platformBusinessApiEvidenceItems.value.length;
  const verified = platformBusinessApiVerifiedEvidenceItems.value.length;
  const missingRequiredOperations = platformBusinessApiMissingRequiredOperationItems.value;
  const gateCheck = platformBusinessApiEvidenceGateCheck.value;
  const gatePassed = platformBusinessApiEvidenceGatePassed.value;
  const gateSummary = platformBusinessApiEvidenceGateSummary.value;
  if (fullReadinessRunning.value) {
    return {
      key: 'platform-business-api-evidence',
      label: '平台业务 API 证据',
      value: '严格门禁检查中',
      statusLabel: '检查中',
      hint: '正在读取 automation:full-ready 输出；只有 platform_business_api 证据为 normal，才算 T1706/full_auto 的平台业务 API 证据已验收。',
      tone: 'neutral'
    };
  }
  if (!platformStatuses.value.length) {
    return {
      key: 'platform-business-api-evidence',
      label: '平台业务 API 证据',
      value: '平台配置未读取',
      statusLabel: '未读取',
      hint: '刷新后会显示当前平台业务操作模板是否已有真实外部请求成功证据；最终仍要跑 automation:full-ready / automation:evidence-status:strict。',
      tone: 'neutral'
    };
  }
  if (platformAuthorizationDetailFailureCount.value > 0) {
    return {
      key: 'platform-business-api-evidence',
      label: '平台业务 API 证据',
      value: `${verified}/${total} 已联调，${platformAuthorizationDetailFailureCount.value} 个平台详情读取失败`,
      statusLabel: '部分读取失败',
      hint: `平台详情未完整读取，不能证明订单、发货、退款业务 API 已全部接通；严格门禁：${gateSummary}。`,
      tone: 'orange'
    };
  }
  if (!total) {
    return {
      key: 'platform-business-api-evidence',
      label: '平台业务 API 证据',
      value: '未配置业务操作模板',
      statusLabel: '待配置',
      hint: '需要配置订单同步、发货回传、退款查询等真实业务 API 模板，并完成当前配置指纹下的真实联调；full_auto 还必须通过 platform_business_api 严格证据门禁。',
      tone: 'orange'
    };
  }
  if (missingRequiredOperations.length > 0) {
    return {
      key: 'platform-business-api-evidence',
      label: '平台业务 API 证据',
      value: `${verified}/${total} 当前配置已联调；缺 ${missingRequiredOperations.length} 项必需操作`,
      statusLabel: '缺必需操作',
      hint: `必须补齐 ${formatPlatformBusinessApiMissingRequiredOperations(missingRequiredOperations)}，再逐项跑 requireFullCoverage=true 的真实业务 API smoke；只跑通已配置模板不能证明订单、发货、退款 API 全链路已接通。`,
      tone: 'orange'
    };
  }
  if (gatePassed) {
    return {
      key: 'platform-business-api-evidence',
      label: '平台业务 API 证据',
      value: `${verified}/${total} 当前配置已联调；严格门禁已验收`,
      statusLabel: '严格门禁通过',
      hint: '本次页面会话的严格门禁已确认 platform_business_api 为 normal；配置、Token、模板或网络出口变化后必须重新跑 smoke 和严格门禁。',
      tone: 'green'
    };
  }
  return {
    key: 'platform-business-api-evidence',
    label: '平台业务 API 证据',
    value: `${verified}/${total} 当前配置已联调；${gateSummary}`,
    statusLabel:
      gateCheck?.status === 'error'
        ? '严格门禁失败'
        : verified === total
          ? '待严格门禁'
          : '证据待验收',
    hint:
      verified === total
        ? '平台详情已有当前配置指纹下的真实 HTTP 成功日志，但 T1706/full_auto 还必须跑 requireFullCoverage=true 的平台业务 API smoke，并由 automation:evidence-status:strict 读取生产库确认 platform_business_api。'
        : '只有 requestCount>0、externalRequestSent=true、真实 HTTP 成功且回执字段匹配的当前配置日志，才算业务 API 已接通；full_auto 仍要严格门禁通过。',
    tone: gateCheck?.status === 'error' ? 'red' : 'orange'
  };
}

function formatPlatformBusinessApiMissingRequiredOperations(
  items: Array<{ displayName: string; operation: string }>
) {
  return items
    .slice(0, 5)
    .map((item) => `${item.displayName}:${item.operation}`)
    .join(' / ')
    .concat(items.length > 5 ? ` 等 ${items.length} 项` : '');
}

function buildCurrentEvidenceSetting(): ProductionSettingItem {
  const webVerified = runtimeDiagnostics.value?.config.productionVerification.verified === true;
  const actionVerified =
    actionRuntimeDiagnostics.value?.config.productionVerification.verified === true;
  const balanceVerified =
    balanceRuntimeDiagnostics.value?.config.productionVerification.verified === true;
  const loaded =
    runtimeDiagnostics.value && actionRuntimeDiagnostics.value && balanceRuntimeDiagnostics.value;
  if (!loaded) {
    return {
      key: 'current-evidence',
      label: '当前配置生产证据',
      value: '证据状态未读取',
      statusLabel: '未读取',
      hint: '刷新后会显示当前配置指纹下是否已有 Apple 官网成功证据。',
      tone: 'neutral'
    };
  }
  const verifiedCount = [webVerified, actionVerified, balanceVerified].filter(Boolean).length;
  return {
    key: 'current-evidence',
    label: '当前配置生产证据',
    value: `${verifiedCount}/3 已验收`,
    statusLabel: verifiedCount === 3 ? '证据齐全' : '证据待验收',
    hint: '官网状态、动作执行器和余额执行器都必须有当前配置指纹下的 Apple 官网页面成功证据，旧配置证据不能算当前生产可用。',
    tone: verifiedCount === 3 ? 'green' : 'orange'
  };
}

function buildSmokeInputSetting(): ProductionSettingItem {
  const result = fullReadinessResult.value;
  const planResult = smokeInputPlanResult.value;
  const checkResult = smokeInputCheckResult.value;
  if (smokeInputCheckRunning.value) {
    return {
      key: 'smoke-input-dir',
      label: 'Smoke 输入目录',
      value: 'Smoke 输入预检中',
      statusLabel: '检查中',
      hint: '正在只读检查当前 smoke 输入文件是否存在、是否仍含占位值以及 full_auto 覆盖是否完整。',
      tone: 'neutral',
      command: '等待本次 automation:smoke-inputs-check 结束'
    };
  }
  if (smokeInputPlanRunning.value) {
    return {
      key: 'smoke-input-dir',
      label: 'Smoke 输入目录',
      value: 'Smoke 填写计划生成中',
      statusLabel: '检查中',
      hint: '正在只读扫描 smoke 输入文件，列出缺失字段、占位字段和 full_auto 覆盖提醒。',
      tone: 'neutral',
      command: '等待本次 automation:smoke-inputs:plan 结束'
    };
  }
  if (fullReadinessRunning.value) {
    return {
      key: 'smoke-input-dir',
      label: 'Smoke 输入目录',
      value: '严格门禁检查中',
      statusLabel: '检查中',
      hint: '正在由后端严格门禁读取 FULL_AUTOMATION_SMOKE_INPUT_DIR 或默认 /secure，并检查 smoke 输入文件待填状态。',
      tone: 'neutral',
      command: '等待本次 automation:full-ready 结束'
    };
  }
  if (!result && !planResult && !checkResult) {
    return {
      key: 'smoke-input-dir',
      label: 'Smoke 输入目录',
      value: '未运行严格门禁',
      statusLabel: '待确认',
      hint: '点击运行严格门禁后，后台会显示当前 API 进程读取的 FULL_AUTOMATION_SMOKE_INPUT_DIR 或 /secure；前端不会猜目录，也不能把本地路径当成生产已配置。',
      tone: 'orange',
      command: 'npm run automation:full-ready'
    };
  }

  const targetDir =
    checkResult?.defaultTargetDir ??
    planResult?.defaultTargetDir ??
    result?.smokeInputDefaultTargetDir;
  const fillPlan = planResult?.fillPlan ?? result?.smokeInputFillPlan ?? [];
  const checks = checkResult?.checks ?? result?.smokeInputChecks ?? [];
  const fillPlanIssueCount = fillPlan.filter((item) => item.status !== 'filled_candidate').length;
  const checkIssueCount = checks.filter((item) =>
    ['error', 'critical', 'warning'].includes(item.status)
  ).length;
  const issueParts = [
    fillPlan.length ? `${fillPlanIssueCount}/${fillPlan.length} 项待填或异常` : '',
    checks.length ? `${checkIssueCount}/${checks.length} 项预检需处理` : ''
  ].filter(Boolean);
  const stalePrefix = checkResult
    ? '这是刚运行的 Smoke 输入预检；'
    : planResult
      ? '这是刚运行的 Smoke 填写计划；'
      : fullReadinessResultFromCurrentSession.value
        ? ''
        : '这是本浏览器 24 小时内保存的上次结果；';
  const value = targetDir ? `当前读取 ${targetDir}` : '严格门禁未返回目录';
  if (!targetDir) {
    return {
      key: 'smoke-input-dir',
      label: 'Smoke 输入目录',
      value,
      statusLabel: '目录未返回',
      hint: `${stalePrefix}严格门禁结果没有返回 smoke 输入目录，请重新运行 automation:full-ready 确认 FULL_AUTOMATION_SMOKE_INPUT_DIR 或默认 /secure 是否可读。`,
      tone: 'orange',
      command: 'npm run automation:full-ready'
    };
  }
  const hasIssues = fillPlanIssueCount > 0 || checkIssueCount > 0;
  return {
    key: 'smoke-input-dir',
    label: 'Smoke 输入目录',
    value,
    statusLabel: hasIssues
      ? '待填真实值'
      : fullReadinessResultFromCurrentSession.value
        ? '目录已确认'
        : '上次目录',
    hint: `${stalePrefix}${issueParts.join('；') || '未发现占位或缺失字段'}。目录可见只证明后端读到了路径，不代表 Apple/平台真实 smoke 已通过，仍必须跑预检、真实 smoke 和生产库证据门禁。`,
    tone: hasIssues || !fullReadinessResultFromCurrentSession.value ? 'orange' : 'green',
    command: hasIssues
      ? 'npm run automation:smoke-inputs:plan && npm run automation:smoke-inputs-check'
      : 'npm run automation:full-ready'
  };
}
</script>

<style scoped>
.content-panel--focus-flash {
  outline: 2px solid color-mix(in srgb, var(--apple-primary) 65%, transparent);
  outline-offset: 3px;
  transition: outline-color 0.2s ease;
}

.capability-summary-grid {
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
}

.production-settings-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 12px;
}

.production-verdict-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
  margin-top: 12px;
}

.production-setting,
.production-verdict-card {
  display: grid;
  gap: 8px;
  min-width: 0;
  border: 1px solid var(--apple-border);
  border-radius: 8px;
  padding: 14px;
  background: var(--apple-surface-soft);
}

.production-setting__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.production-setting span,
.production-verdict-card span {
  color: var(--apple-text-muted);
  font-size: 12px;
}

.production-setting strong,
.production-verdict-card strong {
  color: var(--apple-text);
  overflow-wrap: anywhere;
}

.production-setting p,
.production-verdict-card p {
  margin: 0;
  color: var(--apple-text-muted);
  line-height: 1.6;
}

.production-setting__command {
  color: var(--apple-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace;
  overflow-wrap: anywhere;
}

.production-verdict-card__meta {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--apple-border);
  border-radius: 8px;
  background: var(--apple-surface);
}

.production-verdict-card__meta > div {
  display: grid;
  grid-template-columns: minmax(72px, 0.32fr) minmax(0, 1fr);
  gap: 10px;
  align-items: start;
  min-width: 0;
}

.production-verdict-card__meta span {
  color: var(--apple-text-muted);
  font-size: 12px;
}

.production-verdict-card__meta strong {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--apple-text);
  font-size: 13px;
  line-height: 1.45;
}

.strict-gate-result {
  display: grid;
  gap: 12px;
  margin-top: 12px;
  border: 1px solid var(--apple-border);
  border-radius: 8px;
  padding: 14px;
  background: var(--apple-surface-soft);
}

.strict-gate-result__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.strict-gate-result__notice {
  margin: 0;
  color: var(--apple-text-muted);
  line-height: 1.6;
}

.strict-gate-result__head > div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.strict-gate-result__head span,
.strict-gate-result__meta span {
  color: var(--apple-text-muted);
  font-size: 12px;
}

.strict-gate-result__head strong,
.strict-gate-result__meta strong {
  color: var(--apple-text);
  overflow-wrap: anywhere;
}

.strict-gate-result__meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.strict-gate-result__meta > div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.strict-gate-result__list {
  display: grid;
  gap: 10px;
  border: 1px solid var(--apple-border);
  border-radius: 8px;
  padding: 12px;
  background: var(--apple-surface);
}

.strict-gate-result__list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.strict-gate-result__list-head span {
  color: var(--apple-text-muted);
  font-size: 12px;
}

.strict-gate-result__list-head strong {
  color: var(--apple-text);
}

.strict-gate-result__list ul,
.strict-gate-result__list ol {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.strict-gate-result__list li {
  display: grid;
  gap: 4px;
  min-width: 0;
  border-top: 1px solid var(--apple-border);
  padding-top: 10px;
}

.strict-gate-result__list ol li {
  grid-template-columns: auto minmax(0, 1fr);
  align-items: flex-start;
  gap: 10px;
}

.strict-gate-result__list li strong {
  color: var(--apple-text);
  overflow-wrap: anywhere;
}

.strict-gate-result__list li span {
  color: var(--apple-text-muted);
  font-size: 12px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.strict-gate-result__output {
  max-height: 360px;
  margin: 0;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  border-radius: 8px;
  padding: 12px;
  background: var(--apple-surface);
  color: var(--apple-text);
  font-size: 12px;
  line-height: 1.6;
}

.capability-runtime-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.capability-runtime-card {
  border: 1px solid var(--apple-border);
  border-radius: 8px;
  padding: 14px;
  background: var(--apple-surface-soft);
  min-width: 0;
}

.capability-runtime-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.capability-runtime-card__head > div,
.capability-runtime-card__meta {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.capability-runtime-card span,
.capability-runtime-card__meta span {
  color: var(--apple-text-muted);
  font-size: 12px;
}

.capability-runtime-card strong,
.capability-runtime-card__meta strong {
  color: var(--apple-text);
  overflow-wrap: anywhere;
}

.capability-runtime-card p {
  margin: 12px 0;
  color: var(--apple-text-muted);
  line-height: 1.6;
}

.capability-runtime-card__meta + .capability-runtime-card__meta {
  margin-top: 8px;
}

@media (max-width: 960px) {
  .production-settings-grid,
  .capability-runtime-grid {
    grid-template-columns: 1fr;
  }
}
</style>
