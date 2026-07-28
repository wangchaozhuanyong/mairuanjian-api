<template>
  <PageScaffold
    title="运维监控"
    group="运维与平台"
    phase="Phase 12"
    description="监控 API、数据库、Redis、队列、定时任务、平台同步、Worker、文件存储、磁盘空间和最近错误。"
  >
    <template #actions>
      <AppButton @click="() => refreshCurrentTab()">刷新</AppButton>
      <AppButton variant="soft" @click="goCapabilityCurrentSettings">当前设置</AppButton>
      <AppButton variant="primary" :loading="capturing" @click="captureSnapshot">
        记录快照
      </AppButton>
      <AppButton v-if="activeTab === 'errors'" variant="primary" @click="openErrorDialog">
        记录错误
      </AppButton>
    </template>

    <section class="content-panel" aria-label="运维监控概览">
      <div class="detail-note-grid">
        <div class="detail-note-item">
          <span>API</span>
          <strong>{{ getComponentStatus('API') }}</strong>
          <span>{{ getComponentMessage('API') }}</span>
        </div>
        <div class="detail-note-item">
          <span>数据库</span>
          <strong>{{ getComponentStatus('PostgreSQL') }}</strong>
          <span>{{ getComponentMessage('PostgreSQL') }}</span>
        </div>
        <div class="detail-note-item">
          <span>Redis</span>
          <strong>{{ getComponentStatus('Redis') }}</strong>
          <span>{{ getComponentMessage('Redis') }}</span>
        </div>
        <div class="detail-note-item">
          <span>队列</span>
          <strong>{{ overview?.queue.status ?? '-' }}</strong>
          <span>{{ queueHint }}</span>
        </div>
        <div class="detail-note-item">
          <span>最近错误</span>
          <strong>{{ overview?.recentErrors.length ?? '-' }}</strong>
          <span>最近 8 条</span>
        </div>
      </div>
    </section>

    <section class="content-panel">
      <div class="panel-title-row">
        <PanelTitleHelp :title="activeTabMeta.title" :help="activeTabMeta.description" />
        <div class="inline-actions">
          <StatusChip :tone="activeTabMeta.tone" dot>{{ activeTabMeta.badge }}</StatusChip>
        </div>
      </div>

      <ListRequestError
        v-if="currentTabLoadError"
        :title="`${activeTabMeta.title}加载失败`"
        :message="currentTabLoadError"
        @retry="() => refreshCurrentTab({ force: true })"
      />

      <el-tabs
        v-model="activeTab"
        class="system-tabs ops-monitor-tabs"
        @tab-change="() => refreshCurrentTab()"
      >
        <el-tab-pane label="总览" name="overview">
          <el-table
            v-loading="overviewLoading"
            class="desktop-data-table"
            :data="overview?.components ?? []"
            row-key="name"
          >
            <el-table-column label="服务" min-width="160" prop="name" />
            <el-table-column label="状态" width="110">
              <template #default="{ row }"><OpsStatusTag :status="row.status" /></template>
            </el-table-column>
            <el-table-column label="延迟" width="110">
              <template #default="{ row }">{{ row.latencyMs ?? '-' }} ms</template>
            </el-table-column>
            <el-table-column label="说明" min-width="320" prop="message" />
            <el-table-column label="最近检查" width="180">
              <template #default="{ row }">{{ formatDate(row.checkedAt) }}</template>
            </el-table-column>
          </el-table>
          <div
            v-if="overview?.components?.length"
            class="mobile-record-list"
            aria-label="服务状态移动列表"
          >
            <article
              v-for="component in overview.components"
              :key="component.name"
              class="mobile-record-card"
            >
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ component.name }}</strong>
                  <span>{{ component.message }}</span>
                </div>
                <OpsStatusTag :status="component.status" />
              </div>
              <div class="mobile-record-card__stats">
                <div>
                  <span>延迟</span>
                  <strong>{{ component.latencyMs ?? '-' }} ms</strong>
                </div>
                <div>
                  <span>最近检查</span>
                  <strong>{{ formatDate(component.checkedAt) }}</strong>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="mobile-record-list">
            <div class="apple-core-empty-state">
              <strong>暂无服务状态</strong>
              <span>刷新后显示 API、数据库、Redis 和队列检查结果。</span>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="队列状态" name="queue">
          <div class="current-box">
            <div>
              <span>当前队列</span>
              <strong>{{ queueResult?.current.queueName ?? '-' }}</strong>
            </div>
            <div>
              <span>等待 / 执行 / 失败 / 延迟</span>
              <strong>{{ queueCounts }}</strong>
            </div>
            <OpsStatusTag :status="queueResult?.current.status ?? 'unknown'" />
          </div>
          <el-table class="desktop-data-table" :data="queueResult?.logs.items ?? []" row-key="id">
            <el-table-column label="队列" min-width="160" prop="queueName" />
            <el-table-column label="状态" width="110">
              <template #default="{ row }"><OpsStatusTag :status="row.status" /></template>
            </el-table-column>
            <el-table-column label="等待" width="90" prop="waitingCount" />
            <el-table-column label="执行中" width="90" prop="activeCount" />
            <el-table-column label="失败" width="90" prop="failedCount" />
            <el-table-column label="延迟" width="90" prop="delayedCount" />
            <el-table-column label="检查时间" width="180">
              <template #default="{ row }">{{ formatDate(row.checkedAt) }}</template>
            </el-table-column>
          </el-table>
          <div
            v-if="queueResult?.logs.items.length"
            class="mobile-record-list"
            aria-label="队列状态移动列表"
          >
            <article v-for="log in queueResult.logs.items" :key="log.id" class="mobile-record-card">
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ log.queueName }}</strong>
                  <span>{{ formatDate(log.checkedAt) }}</span>
                </div>
                <OpsStatusTag :status="log.status" />
              </div>
              <div class="mobile-record-card__stats">
                <div>
                  <span>等待</span>
                  <strong>{{ log.waitingCount }}</strong>
                </div>
                <div>
                  <span>执行中</span>
                  <strong>{{ log.activeCount }}</strong>
                </div>
                <div>
                  <span>失败</span>
                  <strong>{{ log.failedCount }}</strong>
                </div>
                <div>
                  <span>延迟</span>
                  <strong>{{ log.delayedCount }}</strong>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="mobile-record-list">
            <div class="apple-core-empty-state">
              <strong>暂无队列日志</strong>
              <span>队列检查后会显示等待、执行、失败和延迟数量。</span>
            </div>
          </div>
          <PaginationBar
            v-model:page="queueQuery.page"
            v-model:page-size="queueQuery.pageSize"
            :total="queueResult?.logs.total ?? 0"
            @change="() => loadQueueStatus()"
          />
        </el-tab-pane>

        <el-tab-pane label="定时任务" name="cron">
          <div class="toolbar">
            <el-input
              v-model="cronQuery.keyword"
              class="toolbar-search"
              placeholder="搜索任务名或失败原因"
              clearable
              @keyup.enter="() => loadCronJobs()"
            />
            <el-select
              v-model="cronQuery.status"
              class="toolbar-select"
              placeholder="状态"
              clearable
            >
              <el-option label="运行中" value="running" />
              <el-option label="成功" value="success" />
              <el-option label="失败" value="failed" />
              <el-option label="跳过" value="skipped" />
            </el-select>
            <AppButton @click="() => loadCronJobs()">查询</AppButton>
          </div>
          <el-table class="desktop-data-table" :data="cronJobs" row-key="id">
            <el-table-column label="任务" min-width="180" prop="jobName" />
            <el-table-column label="状态" width="110">
              <template #default="{ row }"><OpsStatusTag :status="row.status" /></template>
            </el-table-column>
            <el-table-column label="开始" width="180">
              <template #default="{ row }">{{ formatDate(row.startedAt) }}</template>
            </el-table-column>
            <el-table-column label="结束" width="180">
              <template #default="{ row }">{{ formatDate(row.finishedAt) }}</template>
            </el-table-column>
            <el-table-column label="失败原因" min-width="260" prop="errorMessage" />
          </el-table>
          <div v-if="cronJobs.length" class="mobile-record-list" aria-label="定时任务移动列表">
            <article v-for="job in cronJobs" :key="job.id" class="mobile-record-card">
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ job.jobName }}</strong>
                  <span>{{ job.errorMessage || '暂无失败原因' }}</span>
                </div>
                <OpsStatusTag :status="job.status" />
              </div>
              <div class="mobile-record-card__meta">
                <div>
                  <span>开始</span>
                  <strong>{{ formatDate(job.startedAt) }}</strong>
                </div>
                <div>
                  <span>结束</span>
                  <strong>{{ formatDate(job.finishedAt) }}</strong>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="mobile-record-list">
            <div class="apple-core-empty-state">
              <strong>暂无定时任务</strong>
              <span>调整筛选或刷新后查看执行记录。</span>
            </div>
          </div>
          <PaginationBar
            v-model:page="cronQuery.page"
            v-model:page-size="cronQuery.pageSize"
            :total="cronTotal"
            @change="() => loadCronJobs()"
          />
        </el-tab-pane>

        <el-tab-pane label="平台同步" name="platforms">
          <el-table
            class="desktop-data-table"
            :data="platformResult?.current ?? []"
            row-key="platform"
          >
            <el-table-column label="平台" width="130">
              <template #default="{ row }">{{ getPlatformLabel(row.platform) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="110">
              <template #default="{ row }"><OpsStatusTag :status="row.status" /></template>
            </el-table-column>
            <el-table-column label="同步类型" width="120" prop="syncType" />
            <el-table-column label="错误率" width="100" prop="errorRate" />
            <el-table-column label="最近失败" min-width="260" prop="errorMessage" />
            <el-table-column label="最近检查" width="180">
              <template #default="{ row }">{{ formatDate(row.lastCheckedAt) }}</template>
            </el-table-column>
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <div class="table-action-group">
                  <AppButton size="small" variant="ghost" @click="testPlatform(row.platform)">
                    检查
                  </AppButton>
                </div>
              </template>
            </el-table-column>
          </el-table>
          <div
            v-if="platformResult?.current.length"
            class="mobile-record-list"
            aria-label="平台状态移动列表"
          >
            <article
              v-for="platform in platformResult.current"
              :key="platform.platform"
              class="mobile-record-card"
            >
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ getPlatformLabel(platform.platform) }}</strong>
                  <span>{{ platform.errorMessage || '暂无失败信息' }}</span>
                </div>
                <OpsStatusTag :status="platform.status" />
              </div>
              <div class="mobile-record-card__stats">
                <div>
                  <span>同步类型</span>
                  <strong>{{ platform.syncType || '-' }}</strong>
                </div>
                <div>
                  <span>错误率</span>
                  <strong>{{ platform.errorRate }}</strong>
                </div>
                <div>
                  <span>最近检查</span>
                  <strong>{{ formatDate(platform.lastCheckedAt) }}</strong>
                </div>
              </div>
              <div class="mobile-record-card__actions">
                <AppButton size="small" variant="ghost" @click="testPlatform(platform.platform)">
                  检查配置
                </AppButton>
              </div>
            </article>
          </div>
          <div v-else class="mobile-record-list">
            <div class="apple-core-empty-state">
              <strong>暂无平台状态</strong>
              <span>刷新后显示 Telegram、文件存储、自动化服务等接口状态。</span>
            </div>
          </div>

          <h3 class="section-title">平台同步日志</h3>
          <el-table
            class="desktop-data-table"
            :data="platformResult?.logs.items ?? []"
            row-key="id"
          >
            <el-table-column label="平台" width="120">
              <template #default="{ row }">{{ getPlatformLabel(row.platform) }}</template>
            </el-table-column>
            <el-table-column label="类型" width="110" prop="syncType" />
            <el-table-column label="结果" width="100">
              <template #default="{ row }">
                <StatusChip :tone="row.status === 'success' ? 'green' : 'red'" dot>
                  {{ row.status === 'success' ? '成功' : '失败' }}
                </StatusChip>
              </template>
            </el-table-column>
            <el-table-column label="请求数" width="90" prop="requestCount" />
            <el-table-column label="错误率" width="90" prop="errorRate" />
            <el-table-column label="失败原因" min-width="240" prop="errorMessage" />
            <el-table-column label="完成时间" width="180">
              <template #default="{ row }">{{ formatDate(row.finishedAt) }}</template>
            </el-table-column>
          </el-table>
          <div
            v-if="platformResult?.logs.items.length"
            class="mobile-record-list"
            aria-label="平台同步日志移动列表"
          >
            <article
              v-for="log in platformResult.logs.items"
              :key="log.id"
              class="mobile-record-card"
            >
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ getPlatformLabel(log.platform) }}</strong>
                  <span>{{ log.syncType }}</span>
                </div>
                <StatusChip :tone="log.status === 'success' ? 'green' : 'red'" dot>
                  {{ log.status === 'success' ? '成功' : '失败' }}
                </StatusChip>
              </div>
              <div class="mobile-record-card__stats">
                <div>
                  <span>请求数</span>
                  <strong>{{ log.requestCount }}</strong>
                </div>
                <div>
                  <span>错误率</span>
                  <strong>{{ log.errorRate }}</strong>
                </div>
                <div>
                  <span>完成时间</span>
                  <strong>{{ formatDate(log.finishedAt) }}</strong>
                </div>
              </div>
              <div v-if="log.errorMessage" class="mobile-record-card__meta">
                <div>
                  <span>失败原因</span>
                  <strong>{{ log.errorMessage }}</strong>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="mobile-record-list">
            <div class="apple-core-empty-state">
              <strong>暂无平台同步日志</strong>
              <span>平台同步任务完成后会显示请求数、错误率和失败原因。</span>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="Apple 节点" name="gateways">
          <div class="toolbar">
            <AppButton variant="primary" @click="openGatewayDialog">配置订阅</AppButton>
            <AppButton
              :disabled="!appleGatewayStatus?.configured || gatewaySaving"
              :loading="gatewaySyncing"
              @click="() => syncAppleGateways()"
            >
              同步节点
            </AppButton>
          </div>
          <div class="current-box">
            <div>
              <span>当前订阅</span>
              <strong>{{ appleGatewayStatus?.subscriptionUrlMasked ?? '未保存订阅' }}</strong>
            </div>
            <div>
              <span>订阅参数</span>
              <strong>{{ appleGatewaySubscriptionQueryText }}</strong>
            </div>
            <div>
              <span>订阅来源</span>
              <strong>{{ appleGatewayStatus?.subscriptionHost ?? '-' }}</strong>
            </div>
            <div>
              <span>可用 / 总节点</span>
              <strong>{{ appleGatewayAvailability }}</strong>
            </div>
            <div>
              <span>国家分组</span>
              <strong>{{ appleGatewayCountryText }}</strong>
            </div>
            <div>
              <span>保存时间</span>
              <strong>{{ formatDate(appleGatewayStatus?.updatedAt) }}</strong>
            </div>
            <div>
              <span>上次同步</span>
              <strong>{{ formatDate(appleGatewayStatus?.lastSyncedAt) }}</strong>
            </div>
            <div>
              <span>同步状态</span>
              <strong>{{ appleGatewaySyncText }}</strong>
            </div>
            <div>
              <span>使用边界</span>
              <strong>{{ appleGatewayBoundaryText }}</strong>
            </div>
            <StatusChip :tone="appleGatewayStatus?.configured ? 'green' : 'orange'" dot>
              {{ appleGatewayStatus?.configured ? '已配置' : '未配置' }}
            </StatusChip>
          </div>
          <el-table
            v-loading="gatewayLoading"
            class="desktop-data-table"
            :data="appleGatewayStatus?.nodes ?? []"
            row-key="id"
          >
            <el-table-column label="节点" min-width="220" prop="name" />
            <el-table-column label="国家" width="120">
              <template #default="{ row }">{{ formatCountryCode(row.countryCode) }}</template>
            </el-table-column>
            <el-table-column label="协议" width="110" prop="protocol" />
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <StatusChip :tone="getGatewayStatusTone(row.status)" dot>
                  {{ formatGatewayStatus(row.status) }}
                </StatusChip>
              </template>
            </el-table-column>
            <el-table-column label="延迟" width="100">
              <template #default="{ row }">{{ row.latencyMs ?? '-' }} ms</template>
            </el-table-column>
            <el-table-column label="最近检测" width="180">
              <template #default="{ row }">{{ formatDate(row.lastCheckedAt) }}</template>
            </el-table-column>
            <el-table-column label="失败原因" min-width="220" prop="failureReason" />
          </el-table>
          <div
            v-if="appleGatewayStatus?.nodes.length"
            class="mobile-record-list"
            aria-label="Apple 节点移动列表"
          >
            <article
              v-for="node in appleGatewayStatus.nodes"
              :key="node.id"
              class="mobile-record-card"
            >
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ node.name }}</strong>
                  <span>{{ formatCountryCode(node.countryCode) }} · {{ node.protocol }}</span>
                </div>
                <StatusChip :tone="getGatewayStatusTone(node.status)" dot>
                  {{ formatGatewayStatus(node.status) }}
                </StatusChip>
              </div>
              <div class="mobile-record-card__stats">
                <div>
                  <span>延迟</span>
                  <strong>{{ node.latencyMs ?? '-' }} ms</strong>
                </div>
                <div>
                  <span>最近检测</span>
                  <strong>{{ formatDate(node.lastCheckedAt) }}</strong>
                </div>
              </div>
              <div v-if="node.failureReason" class="mobile-record-card__meta">
                <div>
                  <span>失败原因</span>
                  <strong>{{ node.failureReason }}</strong>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="mobile-record-list">
            <div class="apple-core-empty-state">
              <strong>暂无 Apple 检查节点</strong>
              <span>{{ appleGatewayEmptyText }}</span>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="Worker / 存储 / 磁盘" name="resources">
          <div class="current-box">
            <div>
              <span>Apple 自动化证据门</span>
              <strong>{{ appleAutomationEvidenceGateText }}</strong>
            </div>
            <div>
              <span>官网状态证据</span>
              <strong>{{ appleWebEvidenceGateText }}</strong>
            </div>
            <div>
              <span>动作证据</span>
              <strong>{{ appleActionEvidenceGateText }}</strong>
            </div>
            <div>
              <span>余额证据</span>
              <strong>{{ appleBalanceEvidenceGateText }}</strong>
            </div>
            <div>
              <span>平台 OAuth refresh 证据</span>
              <strong>{{ platformOAuthRefreshEvidenceGateText }}</strong>
            </div>
            <div>
              <span>平台业务 API 证据</span>
              <strong>{{ platformBusinessApiEvidenceGateText }}</strong>
            </div>
            <div>
              <span>Smoke 输入目录</span>
              <strong>{{ smokeInputCurrentSetting.text }}</strong>
            </div>
            <div>
              <span>Smoke 输入状态</span>
              <strong>{{ smokeInputCurrentSetting.hint }}</strong>
            </div>
            <div>
              <span>Smoke 下一步</span>
              <strong>{{ smokeInputCurrentSetting.command }}</strong>
            </div>
            <div>
              <span>最终门禁</span>
              <strong>automation:full-ready</strong>
            </div>
            <div>
              <span>证据严格验收</span>
              <strong>automation:evidence-status:strict</strong>
            </div>
            <StatusChip :tone="appleAutomationEvidenceGateTone" dot>
              {{ appleAutomationEvidenceGateBadge }}
            </StatusChip>
          </div>
          <div class="mobile-record-list" aria-label="全自动上线待办">
            <article
              v-for="item in fullAutomationReadinessItems"
              :key="item.key"
              class="mobile-record-card"
            >
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ item.title }}</strong>
                  <span>{{ item.message }}</span>
                </div>
                <StatusChip :tone="item.tone" dot>{{ item.statusLabel }}</StatusChip>
              </div>
              <div class="mobile-record-card__meta">
                <div>
                  <span>下一步</span>
                  <strong>{{ item.nextAction }}</strong>
                </div>
              </div>
              <div
                v-if="item.key === 'full-automation-strict-gate'"
                class="mobile-record-card__actions"
              >
                <AppButton
                  size="small"
                  variant="primary"
                  :loading="fullReadinessRunning"
                  :disabled="
                    smokeInputInitRunning || smokeInputPlanRunning || smokeInputCheckRunning
                  "
                  @click="runFullAutomationReadiness"
                >
                  运行严格门禁
                </AppButton>
                <AppButton
                  size="small"
                  variant="soft"
                  :loading="smokeInputInitRunning"
                  :disabled="
                    fullReadinessRunning || smokeInputPlanRunning || smokeInputCheckRunning
                  "
                  @click="initializeSmokeInputTemplates"
                >
                  初始化 Smoke 模板
                </AppButton>
                <AppButton
                  size="small"
                  variant="soft"
                  :loading="smokeInputPlanRunning"
                  :disabled="
                    fullReadinessRunning || smokeInputInitRunning || smokeInputCheckRunning
                  "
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
              </div>
            </article>
            <article
              v-if="fullReadinessResult"
              class="mobile-record-card"
              aria-label="全自动严格门禁结果"
            >
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>上次严格门禁结果</strong>
                  <span>{{ fullReadinessResult.message }}</span>
                </div>
                <StatusChip :tone="fullReadinessResultTone" dot>
                  {{ fullReadinessResultStatusLabel }}
                </StatusChip>
              </div>
              <p class="muted-block">
                {{
                  fullReadinessResultFromCurrentSession
                    ? '这是本次页面会话刚运行的严格门禁结果；配置变化后仍需重新运行。'
                    : '这是本浏览器 24 小时内保存的上次运行结果，只用于复查；不能证明当前配置仍然通过。'
                }}
              </p>
              <div class="mobile-record-card__stats">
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
                class="mobile-record-card__meta"
                aria-label="严格门禁下一步"
              >
                <div>
                  <span>下一步</span>
                  <strong>{{ fullReadinessNextActions.length }} 项</strong>
                </div>
                <div v-for="item in fullReadinessNextActions" :key="item">
                  <strong>{{ item }}</strong>
                </div>
              </div>
              <div
                v-if="fullReadinessFailedSections.length"
                class="mobile-record-card__meta"
                aria-label="严格门禁失败段"
              >
                <div>
                  <span>还没通过</span>
                  <strong>{{ fullReadinessFailedSections.length }} 项</strong>
                </div>
                <div v-for="item in fullReadinessFailedSections" :key="item.title">
                  <span>{{ item.title }}</span>
                  <strong>{{ item.nextAction }}</strong>
                </div>
              </div>
              <div
                v-if="fullReadinessRepairSteps.length"
                class="mobile-record-card__meta"
                aria-label="严格门禁修复顺序"
              >
                <div>
                  <span>修复顺序</span>
                  <strong>{{ fullReadinessRepairSteps.length }} 步</strong>
                </div>
                <div v-for="item in fullReadinessRepairSteps" :key="`${item.status}-${item.title}`">
                  <span>{{ item.status }} · {{ item.title }}</span>
                  <strong>{{ item.action }}</strong>
                </div>
              </div>
              <div
                v-if="fullReadinessProductionDatabaseChecks.length"
                class="mobile-record-card__meta"
                aria-label="生产数据库诊断项"
              >
                <div>
                  <span>生产库诊断</span>
                  <strong>{{ fullReadinessProductionDatabaseChecks.length }} 项</strong>
                </div>
                <div v-for="item in fullReadinessProductionDatabaseChecks" :key="item.key">
                  <span>{{ item.label }} · {{ formatOpsStatus(item.status) }}</span>
                  <strong>{{ item.message }}</strong>
                  <strong v-if="item.nextActions?.length">
                    下一步：{{ item.nextActions.join(' / ') }}
                  </strong>
                </div>
              </div>
              <div
                v-if="fullReadinessSmokeInputChecks.length"
                class="mobile-record-card__meta"
                aria-label="全自动 smoke 输入预检项"
              >
                <div>
                  <span>Smoke 输入预检</span>
                  <strong>{{ fullReadinessSmokeInputChecks.length }} 项</strong>
                </div>
                <div v-for="item in fullReadinessSmokeInputChecks" :key="item.key">
                  <span>{{ item.label }} · {{ formatOpsStatus(item.status) }}</span>
                  <strong v-if="item.path">{{ item.path }}</strong>
                  <strong>{{ item.message }}</strong>
                  <strong v-if="item.nextActions?.length">
                    下一步：{{ item.nextActions.join(' / ') }}
                  </strong>
                </div>
              </div>
              <div
                v-if="fullReadinessSmokeInputFillPlan.length"
                class="mobile-record-card__meta"
                aria-label="全自动 smoke 待填字段"
              >
                <div>
                  <span>Smoke 待填字段</span>
                  <strong>{{ fullReadinessSmokeInputFillPlan.length }} 项</strong>
                </div>
                <div v-for="item in fullReadinessSmokeInputFillPlan" :key="item.key">
                  <span> {{ item.label }} · {{ getSmokeInputFillPlanLabel(item.status) }} </span>
                  <strong v-if="item.path">{{ item.path }}</strong>
                  <strong>{{ getSmokeInputFillPlanSummary(item) }}</strong>
                  <strong v-if="item.placeholderPaths?.length">
                    占位：{{ item.placeholderPaths.join(' / ') }}
                  </strong>
                  <strong v-if="item.missingRequiredPaths?.length">
                    缺失：{{ item.missingRequiredPaths.join(' / ') }}
                  </strong>
                  <strong v-if="item.fullAutoWarnings?.length">
                    full_auto：{{ item.fullAutoWarnings.join(' / ') }}
                  </strong>
                  <strong v-if="item.pathArg || item.envKey">
                    传参：{{ item.pathArg || '-' }} / {{ item.envKey || '-' }}
                  </strong>
                  <strong v-if="item.smokeCommand">运行：{{ item.smokeCommand }}</strong>
                  <strong v-if="item.guidance">{{ item.guidance }}</strong>
                </div>
              </div>
              <div
                v-if="fullReadinessEvidenceChecks.length"
                class="mobile-record-card__meta"
                aria-label="严格门禁自动化证据项"
              >
                <div>
                  <span>证据项</span>
                  <strong>{{ fullReadinessEvidenceChecks.length }} 项</strong>
                </div>
                <div v-for="item in fullReadinessEvidenceChecks" :key="item.key">
                  <span>{{ item.key }} · {{ formatOpsStatus(item.status) }}</span>
                  <strong>{{ item.message }}</strong>
                  <strong v-if="item.nextActions?.length">
                    下一步：{{ item.nextActions.join(' / ') }}
                  </strong>
                </div>
              </div>
              <div
                v-if="fullReadinessAppleWebRuntimeChecks.length"
                class="mobile-record-card__meta"
                aria-label="Apple 官网运行时预检项"
              >
                <div>
                  <span>Apple 官网预检</span>
                  <strong>{{ fullReadinessAppleWebRuntimeChecks.length }} 项</strong>
                </div>
                <div v-for="item in fullReadinessAppleWebRuntimeChecks" :key="item.key">
                  <span>{{ item.label }} · {{ formatOpsStatus(item.status) }}</span>
                  <strong>{{ item.message }}</strong>
                </div>
              </div>
              <pre class="json-cell">{{ fullReadinessResult.outputTail }}</pre>
            </article>
            <article
              v-else-if="smokeInputPlanResult"
              class="mobile-record-card"
              aria-label="Smoke 输入填写计划结果"
            >
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>Smoke 输入填写计划</strong>
                  <span>{{ smokeInputPlanResult.message }}</span>
                </div>
                <StatusChip :tone="smokeInputPlanResult.ok ? 'green' : 'orange'" dot>
                  {{ smokeInputPlanResult.ok ? '待真实 smoke' : '待填真实值' }}
                </StatusChip>
              </div>
              <div class="mobile-record-card__stats">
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
                class="mobile-record-card__meta"
                aria-label="Smoke 输入填写计划下一步"
              >
                <div>
                  <span>下一步</span>
                  <strong>{{ smokeInputPlanResult.nextActions.length }} 项</strong>
                </div>
                <div v-for="item in smokeInputPlanResult.nextActions" :key="item">
                  <strong>{{ item }}</strong>
                </div>
              </div>
              <div class="mobile-record-card__meta" aria-label="Smoke 输入填写计划项">
                <div>
                  <span>Smoke 待填字段</span>
                  <strong>{{ fullReadinessSmokeInputFillPlan.length }} 项</strong>
                </div>
                <div v-for="item in fullReadinessSmokeInputFillPlan" :key="item.key">
                  <span> {{ item.label }} · {{ getSmokeInputFillPlanLabel(item.status) }} </span>
                  <strong v-if="item.path">{{ item.path }}</strong>
                  <strong>{{ getSmokeInputFillPlanSummary(item) }}</strong>
                  <strong v-if="item.placeholderPaths?.length">
                    占位：{{ item.placeholderPaths.join(' / ') }}
                  </strong>
                  <strong v-if="item.missingRequiredPaths?.length">
                    缺失：{{ item.missingRequiredPaths.join(' / ') }}
                  </strong>
                  <strong v-if="item.fullAutoWarnings?.length">
                    full_auto：{{ item.fullAutoWarnings.join(' / ') }}
                  </strong>
                  <strong v-if="item.pathArg || item.envKey">
                    传参：{{ item.pathArg || '-' }} / {{ item.envKey || '-' }}
                  </strong>
                  <strong v-if="item.smokeCommand">运行：{{ item.smokeCommand }}</strong>
                  <strong v-if="item.guidance">{{ item.guidance }}</strong>
                </div>
              </div>
              <pre class="json-cell">{{ smokeInputPlanResult.outputTail }}</pre>
            </article>
            <article
              v-else-if="smokeInputCheckResult"
              class="mobile-record-card"
              aria-label="Smoke 输入预检结果"
            >
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>Smoke 输入预检结果</strong>
                  <span>{{ smokeInputCheckResult.message }}</span>
                </div>
                <StatusChip :tone="smokeInputCheckResult.ok ? 'green' : 'red'" dot>
                  {{ smokeInputCheckResult.ok ? '预检通过' : '预检未通过' }}
                </StatusChip>
              </div>
              <div class="mobile-record-card__stats">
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
                class="mobile-record-card__meta"
                aria-label="Smoke 输入预检下一步"
              >
                <div>
                  <span>下一步</span>
                  <strong>{{ smokeInputCheckResult.nextActions.length }} 项</strong>
                </div>
                <div v-for="item in smokeInputCheckResult.nextActions" :key="item">
                  <strong>{{ item }}</strong>
                </div>
              </div>
              <div class="mobile-record-card__meta" aria-label="Smoke 输入预检项">
                <div>
                  <span>Smoke 输入预检</span>
                  <strong>{{ fullReadinessSmokeInputChecks.length }} 项</strong>
                </div>
                <div v-for="item in fullReadinessSmokeInputChecks" :key="item.key">
                  <span>{{ item.label }} · {{ formatOpsStatus(item.status) }}</span>
                  <strong v-if="item.path">{{ item.path }}</strong>
                  <strong>{{ item.message }}</strong>
                  <strong v-if="item.nextActions?.length">
                    下一步：{{ item.nextActions.join(' / ') }}
                  </strong>
                </div>
              </div>
              <pre class="json-cell">{{ smokeInputCheckResult.outputTail }}</pre>
            </article>
          </div>
          <div class="detail-note-grid">
            <div class="detail-note-item">
              <span>官网 Worker 消费</span>
              <strong>{{ formatAppleWebWorkerConsumerSummary() }}</strong>
              <span>{{ formatRuntimeCheck(appleWebRuntime?.checks, 'worker_enabled') }}</span>
            </div>
            <div class="detail-note-item">
              <span>官网代理 / sing-box</span>
              <strong>{{ formatWebProxySummary() }}</strong>
              <span>{{ formatRuntimeCheck(appleWebRuntime?.checks, 'proxy_or_sidecar') }}</span>
            </div>
            <div class="detail-note-item">
              <span>官网配置指纹</span>
              <strong>{{
                formatFingerprint(appleWebRuntime?.config.workerConfigFingerprint)
              }}</strong>
              <span>{{ formatWebProductionEvidence() }}</span>
            </div>
            <div class="detail-note-item">
              <span>动作执行器</span>
              <strong>{{ formatActionWorkerConfiguredStatus() }}</strong>
              <span>{{
                formatRuntimeCheck(appleActionRuntime?.checks, 'action_worker_command')
              }}</span>
            </div>
            <div class="detail-note-item">
              <span>动作生产证据</span>
              <strong>{{ formatActionEvidenceCount() }}</strong>
              <span>{{
                formatRuntimeCheck(appleActionRuntime?.checks, 'production_verification')
              }}</span>
            </div>
            <div class="detail-note-item">
              <span>余额执行器</span>
              <strong>{{ formatBalanceWorkerConfiguredStatus() }}</strong>
              <span>{{
                formatRuntimeCheck(appleBalanceRuntime?.checks, 'balance_worker_command')
              }}</span>
            </div>
            <div class="detail-note-item">
              <span>余额生产证据</span>
              <strong>{{ formatBalanceEvidenceStatus() }}</strong>
              <span>{{
                formatRuntimeCheck(appleBalanceRuntime?.checks, 'production_verification')
              }}</span>
            </div>
            <div class="detail-note-item">
              <span>会话目录</span>
              <strong>{{ formatSessionDirStatus() }}</strong>
              <span>{{ formatRuntimeCheck(appleWebRuntime?.checks, 'session_dir') }}</span>
            </div>
          </div>
          <el-table class="desktop-data-table" :data="resourceRows" row-key="name">
            <el-table-column label="资源" min-width="160" prop="name" />
            <el-table-column label="状态" width="110">
              <template #default="{ row }"><OpsStatusTag :status="row.status" /></template>
            </el-table-column>
            <el-table-column label="说明" min-width="320" prop="message" />
            <el-table-column label="指标" min-width="320">
              <template #default="{ row }">
                <code class="json-cell">{{ JSON.stringify(row.metrics ?? {}) }}</code>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="resourceRows.length" class="mobile-record-list" aria-label="资源状态移动列表">
            <article
              v-for="resource in resourceRows"
              :key="resource.name"
              class="mobile-record-card"
            >
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ resource.name }}</strong>
                  <span>{{ resource.message }}</span>
                </div>
                <OpsStatusTag :status="resource.status" />
              </div>
              <div class="mobile-record-card__meta">
                <div>
                  <span>指标</span>
                  <strong>{{ JSON.stringify(resource.metrics ?? {}) }}</strong>
                </div>
                <div>
                  <span>最近检查</span>
                  <strong>{{ formatDate(resource.checkedAt) }}</strong>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="mobile-record-list">
            <div class="apple-core-empty-state">
              <strong>暂无资源状态</strong>
              <span>刷新后显示 Worker、文件存储和磁盘空间指标。</span>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="最近错误" name="errors">
          <div class="toolbar">
            <el-input
              v-model="errorQuery.keyword"
              class="toolbar-search"
              placeholder="搜索模块、错误信息、堆栈"
              clearable
              @keyup.enter="() => loadErrors()"
            />
            <el-select
              v-model="errorQuery.level"
              class="toolbar-select"
              placeholder="级别"
              clearable
            >
              <el-option
                v-for="option in errorLevelOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
            <AppButton @click="() => loadErrors()">查询</AppButton>
          </div>
          <el-table class="desktop-data-table" :data="errors" row-key="id">
            <el-table-column label="级别" width="100">
              <template #default="{ row }">
                <StatusChip :tone="getErrorTone(row.level)" dot>
                  {{ formatErrorLevel(row.level) }}
                </StatusChip>
              </template>
            </el-table-column>
            <el-table-column label="模块" width="140" prop="module" />
            <el-table-column label="错误信息" min-width="320" prop="message" />
            <el-table-column label="时间" width="180">
              <template #default="{ row }">{{ formatDate(row.occurredAt) }}</template>
            </el-table-column>
          </el-table>
          <div v-if="errors.length" class="mobile-record-list" aria-label="错误日志移动列表">
            <article v-for="error in errors" :key="error.id" class="mobile-record-card">
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ error.message }}</strong>
                  <span>{{ error.module }} · {{ formatDate(error.occurredAt) }}</span>
                </div>
                <StatusChip :tone="getErrorTone(error.level)" dot>
                  {{ formatErrorLevel(error.level) }}
                </StatusChip>
              </div>
              <div v-if="error.stack" class="mobile-record-card__meta">
                <div>
                  <span>堆栈</span>
                  <strong>{{ error.stack }}</strong>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="mobile-record-list">
            <div class="apple-core-empty-state">
              <strong>暂无错误日志</strong>
              <span>系统运行错误会记录到这里。</span>
            </div>
          </div>
          <PaginationBar
            v-model:page="errorQuery.page"
            v-model:page-size="errorQuery.pageSize"
            :total="errorTotal"
            @change="() => loadErrors()"
          />
        </el-tab-pane>

        <el-tab-pane label="健康快照" name="snapshots">
          <el-table class="desktop-data-table" :data="snapshots" row-key="id">
            <el-table-column label="API" width="100">
              <template #default="{ row }"><OpsStatusTag :status="row.apiStatus" /></template>
            </el-table-column>
            <el-table-column label="DB" width="100">
              <template #default="{ row }"><OpsStatusTag :status="row.dbStatus" /></template>
            </el-table-column>
            <el-table-column label="Redis" width="100">
              <template #default="{ row }"><OpsStatusTag :status="row.redisStatus" /></template>
            </el-table-column>
            <el-table-column label="队列" width="100">
              <template #default="{ row }"><OpsStatusTag :status="row.queueStatus" /></template>
            </el-table-column>
            <el-table-column label="Worker" width="110">
              <template #default="{ row }"><OpsStatusTag :status="row.workerStatus" /></template>
            </el-table-column>
            <el-table-column label="磁盘使用率" width="120" prop="diskUsage" />
            <el-table-column label="检查时间" width="180">
              <template #default="{ row }">{{ formatDate(row.checkedAt) }}</template>
            </el-table-column>
          </el-table>
          <div v-if="snapshots.length" class="mobile-record-list" aria-label="健康快照移动列表">
            <article v-for="snapshot in snapshots" :key="snapshot.id" class="mobile-record-card">
              <div class="mobile-record-card__head">
                <div class="mobile-record-card__title">
                  <strong>{{ formatDate(snapshot.checkedAt) }}</strong>
                  <span>磁盘使用率：{{ snapshot.diskUsage || '-' }}</span>
                </div>
                <OpsStatusTag :status="snapshot.apiStatus" />
              </div>
              <div class="mobile-record-card__chips">
                <OpsStatusTag :status="snapshot.apiStatus" />
                <OpsStatusTag :status="snapshot.dbStatus" />
                <OpsStatusTag :status="snapshot.redisStatus" />
                <OpsStatusTag :status="snapshot.queueStatus" />
                <OpsStatusTag :status="snapshot.workerStatus" />
              </div>
              <div class="mobile-record-card__stats">
                <div>
                  <span>API</span>
                  <strong>{{ snapshot.apiStatus }}</strong>
                </div>
                <div>
                  <span>DB</span>
                  <strong>{{ snapshot.dbStatus }}</strong>
                </div>
                <div>
                  <span>Redis</span>
                  <strong>{{ snapshot.redisStatus }}</strong>
                </div>
                <div>
                  <span>队列</span>
                  <strong>{{ snapshot.queueStatus }}</strong>
                </div>
                <div>
                  <span>Worker</span>
                  <strong>{{ snapshot.workerStatus }}</strong>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="mobile-record-list">
            <div class="apple-core-empty-state">
              <strong>暂无健康快照</strong>
              <span>点击记录快照后会保存关键组件状态。</span>
            </div>
          </div>
          <PaginationBar
            v-model:page="snapshotQuery.page"
            v-model:page-size="snapshotQuery.pageSize"
            :total="snapshotTotal"
            @change="() => loadSnapshots()"
          />
        </el-tab-pane>
      </el-tabs>
    </section>

    <el-dialog
      v-model="gatewayDialogVisible"
      title="Apple 检查节点订阅"
      width="min(640px, calc(100vw - 24px))"
    >
      <div v-loading="gatewayLoading" class="current-box">
        <div>
          <span>当前订阅</span>
          <strong>{{ appleGatewayStatus?.subscriptionUrlMasked ?? '未保存订阅' }}</strong>
        </div>
        <div>
          <span>订阅参数</span>
          <strong>{{ appleGatewaySubscriptionQueryText }}</strong>
        </div>
        <div>
          <span>订阅来源</span>
          <strong>{{ appleGatewayStatus?.subscriptionHost ?? '-' }}</strong>
        </div>
        <div>
          <span>可用 / 总节点</span>
          <strong>{{ appleGatewayAvailability }}</strong>
        </div>
        <div>
          <span>上次同步</span>
          <strong>{{ formatDate(appleGatewayStatus?.lastSyncedAt) }}</strong>
        </div>
        <div>
          <span>同步状态</span>
          <strong>{{ appleGatewaySyncText }}</strong>
        </div>
      </div>
      <el-form label-width="110px">
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="订阅 URL"
              purpose="保存 Apple 官网检查 Worker 使用的节点订阅，后台会加密保存。"
              example="粘贴节点平台提供的订阅链接，保存后列表只显示脱敏摘要。"
            />
          </template>
          <el-input
            v-model="gatewayForm.subscriptionUrl"
            type="password"
            show-password
            placeholder="https://example.com/sub?token=..."
          />
        </el-form-item>
        <el-form-item>
          <el-checkbox v-model="gatewayForm.clearSubscription">清空当前订阅和节点</el-checkbox>
        </el-form-item>
      </el-form>
      <template #footer>
        <AppButton @click="gatewayDialogVisible = false">取消</AppButton>
        <AppButton
          variant="primary"
          :loading="gatewaySaving || gatewaySyncing"
          @click="saveGatewaySubscription"
        >
          {{ gatewayForm.clearSubscription ? '清空' : '保存并同步' }}
        </AppButton>
      </template>
    </el-dialog>

    <el-dialog
      v-model="errorDialogVisible"
      title="记录运维错误"
      width="min(620px, calc(100vw - 24px))"
    >
      <el-form label-width="90px">
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="级别"
              purpose="标记这条运维错误的严重程度，便于排序和排查。"
              example="普通记录选 Info，影响功能选 Error，系统不可用选 Fatal。"
            />
          </template>
          <el-select v-model="errorForm.level">
            <el-option
              v-for="option in errorLevelOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item required>
          <template #label>
            <FieldHelpLabel
              label="模块"
              purpose="错误发生的模块或服务名称。"
              example="可以填 api、admin、worker、platform-sync。"
            />
          </template>
          <el-input v-model="errorForm.module" />
        </el-form-item>
        <el-form-item required>
          <template #label>
            <FieldHelpLabel
              label="信息"
              purpose="错误的简短描述，方便列表中快速判断问题。"
              example="可以写平台同步失败、数据库连接异常、队列积压。"
            />
          </template>
          <el-input v-model="errorForm.message" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="上下文 JSON"
              purpose="补充错误上下文，必须是合法 JSON，便于后续排查。"
              example='可以填 {"platform":"telegram","reason":"发送失败"}；没有上下文可留空。'
            />
          </template>
          <el-input v-model="errorForm.contextText" type="textarea" :rows="4" />
        </el-form-item>
      </el-form>
      <template #footer>
        <AppButton @click="errorDialogVisible = false">取消</AppButton>
        <AppButton variant="primary" :loading="savingError" @click="createError">保存</AppButton>
      </template>
    </el-dialog>
  </PageScaffold>
</template>

<script setup lang="ts">
import { ElMessage } from 'element-plus';
import { computed, onActivated, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { getApiErrorMessage } from '@/api/client';
import { dataCenterApi, opsApi, type DataDictionaryQuery } from '@/api/system';
import AppButton from '@/components/ui/AppButton.vue';
import FieldHelpLabel from '@/components/ui/FieldHelpLabel.vue';
import ListRequestError from '@/components/ui/ListRequestError.vue';
import OpsStatusTag from '@/components/ui/OpsStatusTag.vue';
import PaginationBar from '@/components/ui/PaginationBar.vue';
import PageScaffold from '@/components/ui/PageScaffold.vue';
import PanelTitleHelp from '@/components/ui/PanelTitleHelp.vue';
import StatusChip from '@/components/ui/StatusChip.vue';
import { usePageRefresh } from '@/composables/pageRefresh';
import { OPS_ERROR_LEVEL_DICTIONARY_GROUP } from '@/config/quickSettings';
import { formatAppleRegionLabel } from '@/utils/appleAccountRegion';
import { getLoadErrorMessage } from '@/utils/loadErrorMessage';
import type {
  AppleActionRuntimeDiagnostics,
  AppleBalanceRuntimeDiagnostics,
  AppleWebGatewayStatus,
  AppleWebRuntimeDiagnosticCheck,
  AppleWebRuntimeDiagnostics,
  CronJobLog,
  CronJobLogStatus,
  DataDictionary,
  ErrorLog,
  ErrorLogLevel,
  FullAutomationReadinessRunResult,
  FullAutomationSmokeInputsCheckResult,
  FullAutomationSmokeInputsInitResult,
  FullAutomationSmokeInputsPlanResult,
  OpsComponentStatus,
  OpsHealthStatus,
  OpsOverview,
  PlatformAuthorizationConfig,
  PlatformInterfaceStatus,
  PlatformSyncLogStatus,
  SystemHealthSnapshot
} from '@/types/system';
import {
  createSmartQueryKey,
  getSmartQueryData,
  invalidateSmartQueries,
  refreshSmartQuery
} from '@/utils/smartQuery';
import {
  loadLastFullAutomationReadinessResult,
  saveLastFullAutomationReadinessResult
} from '@/utils/fullAutomationReadinessHistory';
import { onRealtimeQueryInvalidated } from '@/realtime/realtimeQueryEvents';
import {
  buildOpsErrorLevelOptions,
  getOpsErrorLevelLabel,
  isOpsErrorLevel
} from '@/utils/systemQuickOptions';

const router = useRouter();

function goCapabilityCurrentSettings() {
  void router.push('/system/capabilities#current-settings');
}

const overview = ref<OpsOverview | null>(null);
const overviewLoading = ref(false);
const activeTab = ref('overview');
const capturing = ref(false);
const activeOverviewQueryKey = ref('');
const activeQueueQueryKey = ref('');
const activeCronQueryKey = ref('');
const activePlatformQueryKey = ref('');
const activeGatewayQueryKey = ref('');
const activeResourcesQueryKey = ref('');
const activeErrorsQueryKey = ref('');
const activeSnapshotsQueryKey = ref('');
const activatedOnce = ref(false);
const errorLevelDictionaries = ref<DataDictionary[]>([]);
const currentTabLoadError = ref('');

type OpsQueueStatusResult = Awaited<ReturnType<typeof opsApi.queueStatus>>;
type OpsCronJobsPage = Awaited<ReturnType<typeof opsApi.cronJobs>>;
type OpsPlatformSyncResult = Awaited<ReturnType<typeof opsApi.platformSyncStatus>>;
type OpsAppleWebGatewayStatus = Awaited<ReturnType<typeof opsApi.appleWebGateways>>;
interface OpsResourcesResult {
  rows: OpsComponentStatus[];
  appleWebRuntime: AppleWebRuntimeDiagnostics;
  appleActionRuntime: AppleActionRuntimeDiagnostics;
  appleBalanceRuntime: AppleBalanceRuntimeDiagnostics;
  platformStatuses: PlatformInterfaceStatus[];
  platformAuthorizationDetails: PlatformAuthorizationConfig[];
  platformAuthorizationDetailFailureCount: number;
}
type StatusChipTone = 'blue' | 'green' | 'orange' | 'red' | 'purple' | 'cyan' | 'neutral';
interface FullAutomationReadinessItem {
  key: string;
  title: string;
  statusLabel: string;
  tone: StatusChipTone;
  message: string;
  nextAction: string;
}
interface SmokeInputCurrentSetting {
  key: string;
  text: string;
  statusLabel: string;
  tone: StatusChipTone;
  hint: string;
  command: string;
}
type OpsErrorLogsPage = Awaited<ReturnType<typeof opsApi.errorLogs>>;
type OpsHealthSnapshotsPage = Awaited<ReturnType<typeof opsApi.healthSnapshots>>;

const queueResult = ref<OpsQueueStatusResult | null>(null);
const queueQuery = reactive({
  page: 1,
  pageSize: 10,
  queueName: '',
  status: '' as OpsHealthStatus | ''
});

const cronJobs = ref<CronJobLog[]>([]);
const cronTotal = ref(0);
const cronQuery = reactive({
  page: 1,
  pageSize: 10,
  keyword: '',
  status: '' as CronJobLogStatus | ''
});

const platformResult = ref<OpsPlatformSyncResult | null>(null);
const platformQuery = reactive({
  page: 1,
  pageSize: 10,
  platform: '',
  status: '' as PlatformSyncLogStatus | ''
});

const appleGatewayStatus = ref<AppleWebGatewayStatus | null>(null);
const gatewayLoading = ref(false);
const gatewaySyncing = ref(false);
const gatewayDialogVisible = ref(false);
const gatewaySaving = ref(false);
const gatewayForm = reactive({
  subscriptionUrl: '',
  clearSubscription: false
});

const resourceRows = ref<OpsComponentStatus[]>([]);
const appleWebRuntime = ref<AppleWebRuntimeDiagnostics | null>(null);
const appleActionRuntime = ref<AppleActionRuntimeDiagnostics | null>(null);
const appleBalanceRuntime = ref<AppleBalanceRuntimeDiagnostics | null>(null);
const resourcePlatformStatuses = ref<PlatformInterfaceStatus[]>([]);
const resourcePlatformAuthorizationDetails = ref<PlatformAuthorizationConfig[]>([]);
const resourcePlatformAuthorizationDetailFailureCount = ref(0);
const fullReadinessRunning = ref(false);
const smokeInputInitRunning = ref(false);
const smokeInputPlanRunning = ref(false);
const smokeInputCheckRunning = ref(false);
const fullReadinessResult = ref<FullAutomationReadinessRunResult | null>(null);
const smokeInputPlanResult = ref<FullAutomationSmokeInputsPlanResult | null>(null);
const smokeInputCheckResult = ref<FullAutomationSmokeInputsCheckResult | null>(null);
const fullReadinessResultFromCurrentSession = ref(false);

const errors = ref<ErrorLog[]>([]);
const errorTotal = ref(0);
const errorQuery = reactive({
  page: 1,
  pageSize: 10,
  keyword: '',
  module: '',
  level: '' as ErrorLogLevel | ''
});

const snapshots = ref<SystemHealthSnapshot[]>([]);
const snapshotTotal = ref(0);
const snapshotQuery = reactive({ page: 1, pageSize: 10, status: '' as OpsHealthStatus | '' });

const errorDialogVisible = ref(false);
const savingError = ref(false);
const errorForm = reactive({
  level: 'error' as ErrorLogLevel,
  module: 'ops',
  message: '',
  contextText: '{}'
});

const errorLevelOptions = computed(() => buildOpsErrorLevelOptions(errorLevelDictionaries.value));

const queueHint = computed(() => {
  const queue = overview.value?.queue;
  if (!queue) return '等待数据';
  return `等待 ${queue.waitingCount}，失败 ${queue.failedCount}`;
});

const queueCounts = computed(() => {
  const queue = queueResult.value?.current;
  if (!queue) return '-';
  return `${queue.waitingCount} / ${queue.activeCount} / ${queue.failedCount} / ${queue.delayedCount}`;
});
const appleGatewayAvailability = computed(() => {
  const status = appleGatewayStatus.value;
  if (!status) return '-';
  return `${status.availableNodeCount} / ${status.nodeCount}`;
});
const appleGatewaySyncText = computed(() => {
  const status = appleGatewayStatus.value;
  if (!status) return '等待加载';
  if (!status.configured) return '未保存订阅';
  if (status.lastSyncStatus === 'failed') {
    return status.lastSyncError ? `上次同步失败：${status.lastSyncError}` : '上次同步失败';
  }
  if (status.nodeCount === 0) return '订阅已保存，尚未同步出节点';
  if (status.availableNodeCount === 0) return '已同步节点，但暂无可用节点';
  return `已同步 ${status.availableNodeCount} 个可用节点`;
});
const appleGatewaySubscriptionQueryText = computed(() => {
  const status = appleGatewayStatus.value;
  if (!status) return '等待加载';
  if (!status.configured) return '未保存订阅';
  const keys = getMaskedUrlQueryKeys(status.subscriptionUrlMasked);
  if (!keys.length) return '未读取到查询参数';
  return `${keys.join('、')} 已脱敏保存`;
});
const appleGatewayBoundaryText = computed(() => {
  const status = appleGatewayStatus.value;
  if (!status) return '等待读取 Apple 节点设置';
  if (!status.configured) return '未保存订阅，不能当作 Apple 官网 Worker 可用';
  if (status.availableNodeCount <= 0) {
    return '订阅已保存但没有可用节点，不能当作 Apple 官网 Worker 可用';
  }
  return '节点只作为 Apple 出口候选，仍不能当作 Apple 官网 Worker 可用，必须继续取得官网页面证据';
});
const appleGatewayCountryText = computed(() => {
  const summary = appleGatewayStatus.value?.countrySummary ?? [];
  if (!summary.length) return '-';
  return summary
    .map((item) => `${formatCountryCode(item.countryCode)} ${item.available}/${item.total}`)
    .join(' · ');
});
const appleGatewayEmptyText = computed(() =>
  appleGatewayStatus.value?.configured
    ? '订阅已保存但还没有同步出节点，请点击同步节点；保存新订阅会自动同步。'
    : '保存订阅并同步后显示按国家识别的节点。'
);
const appleAutomationEvidenceGatePassed = computed(
  () =>
    Boolean(appleWebRuntime.value?.config.productionVerification.verified) &&
    Boolean(appleActionRuntime.value?.config.productionVerification.verified) &&
    Boolean(appleBalanceRuntime.value?.config.productionVerification.verified) &&
    platformBusinessApiEvidenceGatePassed.value
);
const appleAutomationEvidenceGateText = computed(() => {
  if (!appleWebRuntime.value || !appleActionRuntime.value || !appleBalanceRuntime.value) {
    return '等待读取';
  }

  return appleAutomationEvidenceGatePassed.value ? '已通过' : '未通过，不能宣称全自动可用';
});
const appleAutomationEvidenceGateTone = computed(() =>
  appleAutomationEvidenceGatePassed.value ? 'green' : 'orange'
);
const appleAutomationEvidenceGateBadge = computed(() =>
  appleAutomationEvidenceGatePassed.value ? '证据齐全' : '证据待验收'
);
const appleWebEvidenceGateText = computed(() => {
  const evidence = appleWebRuntime.value?.config.productionVerification;
  if (!evidence) return '等待读取';
  return evidence.verified ? '已验收' : '待验收：缺当前指纹官网成功任务';
});
const appleActionEvidenceGateText = computed(() => {
  const evidence = appleActionRuntime.value?.config.productionVerification;
  if (!evidence) return '等待读取';
  if (evidence.verified) return '5/5 已验收';
  return `${evidence.verifiedTaskCount}/${evidence.requiredTaskCount} 已验收`;
});
const appleBalanceEvidenceGateText = computed(() => {
  const evidence = appleBalanceRuntime.value?.config.productionVerification;
  if (!evidence) return '等待读取';
  return evidence.verified ? '已验收' : '待验收：缺官网余额证据';
});
const platformOAuthRefreshEvidenceGateCheck = computed(() =>
  fullReadinessResultFromCurrentSession.value
    ? getEvidenceStatusCheckFromFullReadiness('platform_oauth_refresh')
    : null
);
const platformOAuthRefreshEvidenceGatePassed = computed(() => {
  if (fullReadinessResult.value?.ok && fullReadinessResultFromCurrentSession.value) return true;
  return platformOAuthRefreshEvidenceGateCheck.value?.status === 'normal';
});
const platformOAuthRefreshEvidenceGateText = computed(() => {
  if (fullReadinessRunning.value) return '检查中';
  if (platformOAuthRefreshEvidenceGatePassed.value) return '已验收';
  const check = platformOAuthRefreshEvidenceGateCheck.value;
  if (check) return check.message || '待验收';
  if (fullReadinessResultFromCurrentSession.value && fullReadinessResult.value) {
    return '生产证据不可读或输出未包含该项';
  }
  return '待运行 automation:full-ready';
});
const platformBusinessApiEvidenceItems = computed(() =>
  resourcePlatformAuthorizationDetails.value.flatMap((item) =>
    item.businessApiOperationEvidence.map((evidence) => ({
      ...evidence,
      platform: item.platform,
      displayName: item.displayName
    }))
  )
);
const platformBusinessApiMissingRequiredOperationItems = computed(() =>
  resourcePlatformAuthorizationDetails.value.flatMap((item) =>
    (item.businessApiMissingRequiredOperations ?? []).map((operation) => ({
      platform: item.platform,
      displayName: item.displayName,
      operation
    }))
  )
);
const platformBusinessApiDetailCoveragePassed = computed(() => {
  if (resourcePlatformAuthorizationDetailFailureCount.value > 0) return false;
  if (platformBusinessApiMissingRequiredOperationItems.value.length > 0) return false;
  const evidenceItems = platformBusinessApiEvidenceItems.value;
  return evidenceItems.length > 0 && evidenceItems.every((item) => item.verified);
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
const platformBusinessApiEvidenceGateText = computed(() => {
  if (fullReadinessRunning.value) return '检查中';
  if (platformBusinessApiEvidenceGatePassed.value) return '已验收';
  const check = platformBusinessApiEvidenceGateCheck.value;
  if (check) return check.message || '待验收';
  if (
    !resourcePlatformStatuses.value.length &&
    !resourcePlatformAuthorizationDetails.value.length
  ) {
    return '待运行 automation:full-ready';
  }
  if (resourcePlatformAuthorizationDetailFailureCount.value > 0) {
    return `${resourcePlatformAuthorizationDetailFailureCount.value} 个平台详情读取失败`;
  }
  if (platformBusinessApiMissingRequiredOperationItems.value.length > 0) {
    return `缺必需操作：${formatPlatformBusinessApiMissingRequiredOperations(
      platformBusinessApiMissingRequiredOperationItems.value
    )}`;
  }

  const total = platformBusinessApiEvidenceItems.value.length;
  const verified = platformBusinessApiEvidenceItems.value.filter((item) => item.verified).length;
  if (!total) return '未配置，不能证明订单/发货/退款 API 已接通';
  return verified === total
    ? `${verified}/${total} 详情已联调，待严格门禁`
    : `${verified}/${total} 待联调`;
});
const fullAutomationReadinessItems = computed<FullAutomationReadinessItem[]>(() => {
  const webRuntime = appleWebRuntime.value;
  const actionRuntime = appleActionRuntime.value;
  const balanceRuntime = appleBalanceRuntime.value;
  const platformEvidenceTotal = platformBusinessApiEvidenceItems.value.length;
  const platformEvidenceVerified = platformBusinessApiEvidenceItems.value.filter(
    (item) => item.verified
  ).length;
  const appleWebSingBoxReady = Boolean(
    webRuntime && (!webRuntime.config.singBoxApiConfigured || webRuntime.config.singBoxApiReachable)
  );
  const appleWebManagedExitConfigured = Boolean(
    webRuntime &&
    appleWebSingBoxReady &&
    (webRuntime.config.proxyConfigured ||
      (webRuntime.config.singBoxApiConfigured && webRuntime.config.singBoxApiReachable))
  );
  const appleWebGatewayConfigured = Boolean(
    webRuntime &&
    (webRuntime.config.gatewayAvailableNodeCount > 0 ||
      webRuntime.config.fallbackGatewayRegions.length > 0)
  );
  const appleWebWorkerConsumerReady = Boolean(
    webRuntime &&
    webRuntime.workerConsumerConfigured &&
    getDiagnosticCheck(webRuntime.checks, 'worker_enabled')?.status !== 'error'
  );
  const appleWebWorkerRuntimeReady = Boolean(
    appleWebWorkerConsumerReady &&
    webRuntime?.config.playwrightPackageAvailable &&
    webRuntime.config.playwrightChromiumExecutableExists
  );
  const platformMissingRequiredOperationText = formatPlatformBusinessApiMissingRequiredOperations(
    platformBusinessApiMissingRequiredOperationItems.value
  );
  const prerequisiteItems = [
    {
      ready: webRuntime?.config.releaseMode === 'full_auto',
      loaded: Boolean(webRuntime)
    },
    {
      ready: appleWebWorkerRuntimeReady,
      loaded: Boolean(webRuntime)
    },
    {
      ready: Boolean(webRuntime && appleWebGatewayConfigured && appleWebManagedExitConfigured),
      loaded: Boolean(webRuntime)
    },
    {
      ready: Boolean(webRuntime?.config.productionVerification.verified),
      loaded: Boolean(webRuntime)
    },
    {
      ready: Boolean(actionRuntime?.workerConfigured && actionRuntime.config.argsParseOk),
      loaded: Boolean(actionRuntime)
    },
    {
      ready: Boolean(actionRuntime?.config.productionVerification.verified),
      loaded: Boolean(actionRuntime)
    },
    {
      ready: Boolean(balanceRuntime?.workerConfigured && balanceRuntime.config.argsParseOk),
      loaded: Boolean(balanceRuntime)
    },
    {
      ready: Boolean(balanceRuntime?.config.productionVerification.verified),
      loaded: Boolean(balanceRuntime)
    },
    {
      ready: platformBusinessApiEvidenceGatePassed.value,
      loaded: Boolean(
        fullReadinessResult.value ||
        fullReadinessRunning.value ||
        resourcePlatformStatuses.value.length ||
        resourcePlatformAuthorizationDetails.value.length ||
        resourcePlatformAuthorizationDetailFailureCount.value
      )
    },
    {
      ready: platformOAuthRefreshEvidenceGatePassed.value,
      loaded: Boolean(fullReadinessResult.value || fullReadinessRunning.value)
    }
  ];
  const allPrerequisitesLoaded = prerequisiteItems.every((item) => item.loaded);
  const allPrerequisitesReady =
    allPrerequisitesLoaded && prerequisiteItems.every((item) => item.ready);

  return [
    buildFullAutomationReadinessItem({
      key: 'release-mode-full-auto',
      title: '发布模式 full_auto',
      loaded: Boolean(webRuntime),
      ready: webRuntime?.config.releaseMode === 'full_auto',
      message: getDiagnosticCheck(webRuntime?.checks, 'release_mode')?.message ?? '',
      nextAction:
        '确认 Apple Worker、动作/余额 Worker、平台业务 API 和生产证据都可用后，再把 FIRST_RELEASE_MODE 设置为 full_auto。可运行 npm run prod:env:set-mode -- --mode=full_auto。'
    }),
    buildFullAutomationReadinessItem({
      key: 'apple-web-worker-runtime',
      title: 'Apple 官网 Worker / Playwright',
      loaded: Boolean(webRuntime),
      ready: appleWebWorkerRuntimeReady,
      message: joinDiagnosticMessages(
        getDiagnosticCheck(webRuntime?.checks, 'worker_enabled')?.message,
        getDiagnosticCheck(webRuntime?.checks, 'playwright_chromium')?.message
      ),
      nextAction:
        '开启 APPLE_WEB_CHECK_WORKER_ENABLED 或专用 Worker，并确认 Playwright Chromium runtime 可用。'
    }),
    buildFullAutomationReadinessItem({
      key: 'apple-web-exit',
      title: 'Apple 出口节点 / 代理',
      loaded: Boolean(webRuntime),
      ready: Boolean(webRuntime && appleWebGatewayConfigured && appleWebManagedExitConfigured),
      message: joinDiagnosticMessages(
        getDiagnosticCheck(webRuntime?.checks, 'gateway_nodes')?.message,
        getDiagnosticCheck(webRuntime?.checks, 'proxy_or_sidecar')?.message
      ),
      nextAction:
        '保存并同步 Apple 节点订阅，或配置 APPLE_WEB_CHECK_GATEWAY_REGIONS；同时必须配置 APPLE_WEB_CHECK_PROXY_SERVER 或 APPLE_WEB_CHECK_SING_BOX_API_URL，单独存在 sing-box 配置文件不能算 full_auto 出口。'
    }),
    buildFullAutomationReadinessItem({
      key: 'apple-web-production-evidence',
      title: 'Apple 官网状态生产证据',
      loaded: Boolean(webRuntime),
      ready: Boolean(webRuntime?.config.productionVerification.verified),
      message: getDiagnosticCheck(webRuntime?.checks, 'production_verification')?.message ?? '',
      nextAction:
        '用真实测试 Apple ID 跑出当前 Worker 指纹下带 Apple 官网页面证据的 check_status 成功任务。'
    }),
    buildFullAutomationReadinessItem({
      key: 'apple-action-worker-runtime',
      title: 'Apple 动作执行器',
      loaded: Boolean(actionRuntime),
      ready: Boolean(actionRuntime?.workerConfigured && actionRuntime.config.argsParseOk),
      message: joinDiagnosticMessages(
        getDiagnosticCheck(actionRuntime?.checks, 'action_worker_command')?.message,
        getDiagnosticCheck(actionRuntime?.checks, 'action_worker_args')?.message
      ),
      nextAction:
        '确认 APPLE_ACTION_WORKER_DISABLED 未开启，保留内置动作 Worker 或替换真实执行器，并运行 apple-action:contract-check -- --strict。'
    }),
    buildFullAutomationReadinessItem({
      key: 'apple-action-production-evidence',
      title: 'Apple 动作生产证据',
      loaded: Boolean(actionRuntime),
      ready: Boolean(actionRuntime?.config.productionVerification.verified),
      message: getDiagnosticCheck(actionRuntime?.checks, 'production_verification')?.message ?? '',
      nextAction:
        '分别用当前动作执行器完成 topup、cancel_subscription、change_phone、change_security、check_renewal 的 Apple 页面成功证据。'
    }),
    buildFullAutomationReadinessItem({
      key: 'apple-balance-worker-runtime',
      title: 'Apple 余额执行器',
      loaded: Boolean(balanceRuntime),
      ready: Boolean(balanceRuntime?.workerConfigured && balanceRuntime.config.argsParseOk),
      message: joinDiagnosticMessages(
        getDiagnosticCheck(balanceRuntime?.checks, 'balance_worker_command')?.message,
        getDiagnosticCheck(balanceRuntime?.checks, 'balance_worker_args')?.message
      ),
      nextAction:
        '确认 APPLE_BALANCE_WORKER_DISABLED 未开启，保留内置余额 Worker 或替换真实执行器，并运行 apple-balance:contract-check -- --strict。'
    }),
    buildFullAutomationReadinessItem({
      key: 'apple-balance-production-evidence',
      title: 'Apple 余额生产证据',
      loaded: Boolean(balanceRuntime),
      ready: Boolean(balanceRuntime?.config.productionVerification.verified),
      message: getDiagnosticCheck(balanceRuntime?.checks, 'production_verification')?.message ?? '',
      nextAction:
        '用真实测试 Apple ID 跑出当前余额执行器指纹下带 Apple 官网余额页面证据的 check_balance 成功任务。'
    }),
    buildFullAutomationReadinessItem({
      key: 'platform-oauth-refresh-evidence',
      title: '平台 OAuth refresh 证据',
      loaded: Boolean(fullReadinessResult.value || fullReadinessRunning.value),
      ready: platformOAuthRefreshEvidenceGatePassed.value,
      statusLabel: platformOAuthRefreshEvidenceGatePassed.value
        ? '证据齐全'
        : fullReadinessRunning.value
          ? '检查中'
          : '待验收',
      tone: platformOAuthRefreshEvidenceGatePassed.value
        ? 'green'
        : fullReadinessRunning.value
          ? 'blue'
          : 'orange',
      message: platformOAuthRefreshEvidenceGateText.value,
      nextAction:
        '先运行 platform-oauth-refresh:smoke 取得 oauth_token_refresh 真实成功日志，再从能访问生产库的环境运行 automation:evidence-status:strict。'
    }),
    buildFullAutomationReadinessItem({
      key: 'platform-business-api-evidence',
      title: '平台订单 / 发货 / 退款 API 证据',
      loaded: Boolean(
        fullReadinessResult.value ||
        fullReadinessRunning.value ||
        resourcePlatformStatuses.value.length ||
        resourcePlatformAuthorizationDetails.value.length ||
        resourcePlatformAuthorizationDetailFailureCount.value
      ),
      ready: platformBusinessApiEvidenceGatePassed.value,
      statusLabel: platformBusinessApiEvidenceGatePassed.value
        ? '严格门禁通过'
        : fullReadinessRunning.value
          ? '检查中'
          : platformBusinessApiDetailCoveragePassed.value
            ? '详情已联调，待门禁'
            : '待验收',
      tone: platformBusinessApiEvidenceGatePassed.value
        ? 'green'
        : fullReadinessRunning.value
          ? 'blue'
          : platformBusinessApiEvidenceGateCheck.value?.status === 'error'
            ? 'red'
            : 'orange',
      message:
        platformBusinessApiEvidenceGateCheck.value?.message ??
        (platformBusinessApiMissingRequiredOperationItems.value.length > 0
          ? `缺必需操作：${platformMissingRequiredOperationText}`
          : platformBusinessApiDetailCoveragePassed.value
            ? `${platformEvidenceVerified}/${platformEvidenceTotal} 项详情证据已联调；仍需 automation:evidence-status:strict 确认 platform_business_api`
            : platformEvidenceTotal > 0
              ? `${platformEvidenceVerified}/${platformEvidenceTotal} 项真实 HTTP 证据已联调`
              : platformBusinessApiEvidenceGateText.value),
      nextAction:
        platformBusinessApiMissingRequiredOperationItems.value.length > 0
          ? `先补齐 ${platformMissingRequiredOperationText} 的业务操作模板，再逐项跑 platform-business-api:smoke 和 automation:evidence-status:strict。`
          : platformBusinessApiDetailCoveragePassed.value
            ? '平台详情证据已齐；继续在能访问生产库的环境运行 automation:evidence-status:strict，确认 platform_business_api 为 normal。'
            : '按平台配置真实业务 API URL、Token、签名和回执字段，并用 requireFullCoverage=true 跑出 order_sync、delivery_push、refund_query 的 externalRequestSent=true 真实成功日志，再运行 automation:evidence-status:strict。'
    }),
    buildFullAutomationReadinessItem({
      key: 'full-automation-strict-gate',
      title: '最终严格门禁',
      loaded: allPrerequisitesLoaded,
      ready: Boolean(fullReadinessResult.value?.ok && fullReadinessResultFromCurrentSession.value),
      statusLabel: getFullReadinessItemStatusLabel(allPrerequisitesReady),
      tone: getFullReadinessItemTone(allPrerequisitesReady),
      message: getFullReadinessItemMessage(allPrerequisitesReady),
      nextAction:
        '在能访问生产库和 Apple/平台执行环境的机器运行 npm run automation:full-ready；只有该命令整体通过后，才能宣称 unattended full automation。'
    })
  ];
});

function formatPlatformBusinessApiMissingRequiredOperations(
  items: Array<{ displayName: string; operation: string }>
) {
  if (!items.length) return '无';
  const text = items
    .slice(0, 5)
    .map((item) => `${item.displayName}:${item.operation}`)
    .join(' / ');
  return items.length > 5 ? `${text} 等 ${items.length} 项` : text;
}

const fullReadinessResultTone = computed<StatusChipTone>(() => {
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
const smokeInputCurrentSetting = computed<SmokeInputCurrentSetting>(() => buildSmokeInputSetting());
const activeTabMeta = computed(() => {
  const metaMap: Record<
    string,
    {
      title: string;
      description: string;
      badge: string;
      tone: 'blue' | 'green' | 'orange' | 'red' | 'purple' | 'cyan' | 'neutral';
    }
  > = {
    overview: {
      title: '服务状态总览',
      description: '统一查看 API、数据库、Redis、队列和基础设施最近检查结果。',
      badge: '总览',
      tone: 'blue'
    },
    queue: {
      title: '队列状态',
      description: '跟踪等待、执行、失败和延迟任务，队列积压需要及时处理。',
      badge: '队列',
      tone: 'orange'
    },
    cron: {
      title: '定时任务',
      description: '查看定时任务执行结果、开始结束时间和失败原因。',
      badge: '定时',
      tone: 'purple'
    },
    platforms: {
      title: '平台同步',
      description:
        '监控 Telegram、文件存储和自动化服务配置/组件状态；未接 Adapter 的平台不代表真实外部 API 已接通。',
      badge: '接口',
      tone: 'cyan'
    },
    gateways: {
      title: 'Apple 检查节点',
      description: '管理 Apple 官网检查 Worker 使用的节点订阅、国家分组和可用状态。',
      badge: '节点',
      tone: 'green'
    },
    resources: {
      title: 'Worker / 存储 / 磁盘',
      description: '聚合自动化 Worker、文件存储和磁盘空间等资源指标。',
      badge: '资源',
      tone: 'green'
    },
    errors: {
      title: '最近错误',
      description: '记录和排查近期错误日志，Fatal/Error 需要优先处理。',
      badge: '错误',
      tone: 'red'
    },
    snapshots: {
      title: '健康快照',
      description: '保留系统关键组件健康状态快照，方便后续排查趋势。',
      badge: '快照',
      tone: 'neutral'
    }
  };
  return metaMap[activeTab.value] ?? metaMap.overview;
});

function buildSmokeInputSetting(): SmokeInputCurrentSetting {
  const result = fullReadinessResult.value;
  const planResult = smokeInputPlanResult.value;
  const checkResult = smokeInputCheckResult.value;
  if (smokeInputCheckRunning.value) {
    return {
      key: 'smoke-input-dir',
      text: 'Smoke 输入预检中',
      statusLabel: '检查中',
      tone: 'neutral',
      hint: '正在只读检查当前 smoke 输入文件是否存在、是否仍含占位值以及 full_auto 覆盖是否完整',
      command: '等待本次 automation:smoke-inputs-check 结束'
    };
  }
  if (smokeInputPlanRunning.value) {
    return {
      key: 'smoke-input-dir',
      text: 'Smoke 填写计划生成中',
      statusLabel: '检查中',
      tone: 'neutral',
      hint: '正在只读扫描 smoke 输入文件，列出缺失字段、占位字段和 full_auto 覆盖提醒',
      command: '等待本次 automation:smoke-inputs:plan 结束'
    };
  }
  if (fullReadinessRunning.value) {
    return {
      key: 'smoke-input-dir',
      text: '严格门禁检查中',
      statusLabel: '检查中',
      tone: 'neutral',
      hint: '正在读取 FULL_AUTOMATION_SMOKE_INPUT_DIR 或 /secure',
      command: '等待本次 automation:full-ready 结束'
    };
  }
  if (!result && !planResult && !checkResult) {
    return {
      key: 'smoke-input-dir',
      text: '未运行严格门禁',
      statusLabel: '待确认',
      tone: 'orange',
      hint: '运行严格门禁后显示 FULL_AUTOMATION_SMOKE_INPUT_DIR 或 /secure',
      command: 'npm run automation:full-ready'
    };
  }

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
    ? '刚运行的 Smoke 输入预检，'
    : planResult
      ? '刚运行的 Smoke 填写计划，'
      : fullReadinessResultFromCurrentSession.value
        ? ''
        : '上次结果，';
  const targetDir =
    checkResult?.defaultTargetDir ??
    planResult?.defaultTargetDir ??
    result?.smokeInputDefaultTargetDir;
  if (!targetDir) {
    return {
      key: 'smoke-input-dir',
      text: '严格门禁未返回目录',
      statusLabel: '目录未返回',
      tone: 'orange',
      hint: `${stalePrefix}需重跑 automation:full-ready 确认目录`,
      command: 'npm run automation:full-ready'
    };
  }
  const issueCount = fillPlanIssueCount + checkIssueCount;
  return {
    key: 'smoke-input-dir',
    text: targetDir,
    statusLabel: issueCount ? '待填真实值' : '目录已确认',
    tone: issueCount || !fullReadinessResultFromCurrentSession.value ? 'orange' : 'green',
    hint: issueCount
      ? `${stalePrefix}${issueParts.join('；')}，目录可见不代表 smoke 通过`
      : `${stalePrefix}目录可见，仍需真实 smoke 和生产库证据门禁`,
    command: issueCount
      ? 'npm run automation:smoke-inputs:plan && npm run automation:smoke-inputs-check'
      : 'npm run automation:full-ready'
  };
}

onMounted(() => {
  fullReadinessResult.value = loadLastFullAutomationReadinessResult();
  fullReadinessResultFromCurrentSession.value = false;
  void refreshCurrentTab({ force: false });
});

onActivated(() => {
  if (!activatedOnce.value) {
    activatedOnce.value = true;
    return;
  }

  void refreshCurrentTab({
    background: true,
    force: false
  });
});

usePageRefresh(
  (options) =>
    refreshCurrentTab({
      background: options.background,
      force: options.force ?? true
    }),
  { label: '运维监控' }
);

const stopRealtimeRefresh = onRealtimeQueryInvalidated(
  [
    'ops-overview',
    'ops-queue-status',
    'ops-cron-jobs',
    'ops-platform-sync',
    'ops-apple-web-gateways',
    'ops-apple-web-runtime',
    'ops-resources',
    'ops-error-logs',
    'ops-health-snapshots',
    'data-dictionaries'
  ],
  ({ scopes }) => {
    const scopeSet = new Set(scopes);
    const requests: Array<Promise<void>> = [];

    if (scopeSet.has('data-dictionaries')) {
      requests.push(loadOpsOptions({ background: true, force: true }));
    }

    if (scopeSet.has('ops-overview')) {
      requests.push(loadOverview({ background: Boolean(overview.value), force: true }));
    }

    if (activeTab.value === 'queue' && scopeSet.has('ops-queue-status')) {
      requests.push(loadQueueStatus({ background: Boolean(queueResult.value), force: true }));
    }

    if (activeTab.value === 'cron' && scopeSet.has('ops-cron-jobs')) {
      requests.push(loadCronJobs({ background: cronJobs.value.length > 0, force: true }));
    }

    if (activeTab.value === 'platforms' && scopeSet.has('ops-platform-sync')) {
      requests.push(loadPlatformSync({ background: Boolean(platformResult.value), force: true }));
    }

    if (activeTab.value === 'gateways' && scopeSet.has('ops-apple-web-gateways')) {
      requests.push(
        loadAppleWebGateways({ background: Boolean(appleGatewayStatus.value), force: true })
      );
    }

    if (
      activeTab.value === 'resources' &&
      (scopeSet.has('ops-resources') || scopeSet.has('ops-apple-web-runtime'))
    ) {
      requests.push(loadResources({ background: resourceRows.value.length > 0, force: true }));
    }

    if (activeTab.value === 'errors' && scopeSet.has('ops-error-logs')) {
      requests.push(loadErrors({ background: errors.value.length > 0, force: true }));
    }

    if (activeTab.value === 'snapshots' && scopeSet.has('ops-health-snapshots')) {
      requests.push(loadSnapshots({ background: snapshots.value.length > 0, force: true }));
    }

    void Promise.all(requests);
  }
);

onBeforeUnmount(stopRealtimeRefresh);

async function refreshCurrentTab(options: { background?: boolean; force?: boolean } = {}) {
  if (!options.background) {
    currentTabLoadError.value = '';
  }

  try {
    await loadOpsOptions(options);
    await loadOverview({ background: options.background, force: options.force ?? true });
    if (activeTab.value === 'queue') {
      await loadQueueStatus({ background: options.background, force: options.force ?? true });
    }
    if (activeTab.value === 'cron') {
      await loadCronJobs({ background: options.background, force: options.force ?? true });
    }
    if (activeTab.value === 'platforms') {
      await loadPlatformSync({ background: options.background, force: options.force ?? true });
    }
    if (activeTab.value === 'gateways') {
      await loadAppleWebGateways({ background: options.background, force: options.force ?? true });
    }
    if (activeTab.value === 'resources') {
      await loadResources({ background: options.background, force: options.force ?? true });
    }
    if (activeTab.value === 'errors') {
      await loadErrors({ background: options.background, force: options.force ?? true });
    }
    if (activeTab.value === 'snapshots') {
      await loadSnapshots({ background: options.background, force: options.force ?? true });
    }
    currentTabLoadError.value = '';
  } catch (error) {
    if (!options.background) {
      currentTabLoadError.value = getLoadErrorMessage(
        error,
        `${activeTabMeta.value.title}加载失败`
      );
      ElMessage.error(currentTabLoadError.value);
    }
  }
}

function buildOpsOptionParams(group: string): DataDictionaryQuery {
  return {
    page: 1,
    pageSize: 50,
    group,
    sortBy: 'sortOrder',
    sortOrder: 'asc'
  };
}

async function loadOpsOptions(options: { background?: boolean; force?: boolean } = {}) {
  try {
    const errorLevels = await dataCenterApi.listDictionaries(
      buildOpsOptionParams(OPS_ERROR_LEVEL_DICTIONARY_GROUP)
    );
    errorLevelDictionaries.value = errorLevels.items;
  } catch (error) {
    if (!options.background) {
      ElMessage.error(error instanceof Error ? error.message : '加载运维选项失败');
    }
  }
}

async function loadOverview(options: { background?: boolean; force?: boolean } = {}) {
  const key = createSmartQueryKey('ops-overview');
  const cached = getSmartQueryData<OpsOverview>(key);

  activeOverviewQueryKey.value = key;

  if (cached) {
    overview.value = cached;
  }

  overviewLoading.value = !cached && !options.background;

  try {
    const result = await refreshSmartQuery({
      key,
      fetcher: () => opsApi.overview(),
      force: options.force ?? true
    });

    if (activeOverviewQueryKey.value !== key) {
      return;
    }

    if (result.changed || !cached) {
      overview.value = result.data;
    }
  } finally {
    if (activeOverviewQueryKey.value === key) {
      overviewLoading.value = false;
    }
  }
}

async function loadQueueStatus(options: { background?: boolean; force?: boolean } = {}) {
  const params = {
    ...queueQuery,
    queueName: queueQuery.queueName || undefined,
    status: queueQuery.status || undefined
  };
  const key = createSmartQueryKey('ops-queue-status', params);
  const cached = getSmartQueryData<OpsQueueStatusResult>(key);

  activeQueueQueryKey.value = key;

  if (cached) {
    queueResult.value = cached;
  }

  const result = await refreshSmartQuery({
    key,
    fetcher: () => opsApi.queueStatus(params),
    force: options.force ?? true
  });

  if (activeQueueQueryKey.value === key && (result.changed || !cached)) {
    queueResult.value = result.data;
  }
}

async function loadCronJobs(options: { background?: boolean; force?: boolean } = {}) {
  const params = {
    ...cronQuery,
    keyword: cronQuery.keyword || undefined,
    status: cronQuery.status || undefined
  };
  const key = createSmartQueryKey('ops-cron-jobs', params);
  const cached = getSmartQueryData<OpsCronJobsPage>(key);

  activeCronQueryKey.value = key;

  if (cached) {
    applyCronJobsResult(cached);
  }

  const result = await refreshSmartQuery({
    key,
    fetcher: () => opsApi.cronJobs(params),
    force: options.force ?? true
  });

  if (activeCronQueryKey.value === key && (result.changed || !cached)) {
    applyCronJobsResult(result.data);
  }
}

async function loadPlatformSync(options: { background?: boolean; force?: boolean } = {}) {
  const params = {
    ...platformQuery,
    platform: platformQuery.platform || undefined,
    status: platformQuery.status || undefined
  };
  const key = createSmartQueryKey('ops-platform-sync', params);
  const cached = getSmartQueryData<OpsPlatformSyncResult>(key);

  activePlatformQueryKey.value = key;

  if (cached) {
    platformResult.value = cached;
  }

  const result = await refreshSmartQuery({
    key,
    fetcher: () => opsApi.platformSyncStatus(params),
    force: options.force ?? true
  });

  if (activePlatformQueryKey.value === key && (result.changed || !cached)) {
    platformResult.value = result.data;
  }
}

async function loadAppleWebGateways(options: { background?: boolean; force?: boolean } = {}) {
  const key = createSmartQueryKey('ops-apple-web-gateways');
  const cached = getSmartQueryData<OpsAppleWebGatewayStatus>(key);

  activeGatewayQueryKey.value = key;

  if (cached) {
    appleGatewayStatus.value = cached;
  }

  gatewayLoading.value = !cached && !options.background;

  try {
    const result = await refreshSmartQuery({
      key,
      fetcher: () => opsApi.appleWebGateways(),
      force: options.force ?? true
    });

    if (activeGatewayQueryKey.value === key && (result.changed || !cached)) {
      appleGatewayStatus.value = result.data;
    }
  } finally {
    if (activeGatewayQueryKey.value === key) {
      gatewayLoading.value = false;
    }
  }
}

async function loadResources(options: { background?: boolean; force?: boolean } = {}) {
  const key = createSmartQueryKey('ops-resources');
  const cached = getSmartQueryData<OpsResourcesResult>(key);

  activeResourcesQueryKey.value = key;

  if (cached) {
    applyResourcesResult(cached);
  }

  const result = await refreshSmartQuery({
    key,
    fetcher: async () => {
      const [
        automationWorkers,
        appleWebRuntimeResult,
        appleActionRuntimeResult,
        appleBalanceRuntimeResult,
        platformStatusResult,
        fileStorageStatus,
        diskSpace
      ] = await Promise.all([
        opsApi.automationWorkers(),
        opsApi.appleWebRuntime(),
        opsApi.appleActionRuntime(),
        opsApi.appleBalanceRuntime(),
        opsApi.platforms(),
        opsApi.fileStorageStatus(),
        opsApi.diskSpace()
      ]);
      const platformAuthorizationDetails = await loadResourcePlatformAuthorizationDetails(
        platformStatusResult.items
      );

      return {
        rows: [
          automationWorkers,
          appleWebRuntimeResult,
          appleActionRuntimeResult,
          appleBalanceRuntimeResult,
          fileStorageStatus,
          diskSpace
        ],
        appleWebRuntime: appleWebRuntimeResult,
        appleActionRuntime: appleActionRuntimeResult,
        appleBalanceRuntime: appleBalanceRuntimeResult,
        platformStatuses: platformStatusResult.items,
        platformAuthorizationDetails: platformAuthorizationDetails.details,
        platformAuthorizationDetailFailureCount: platformAuthorizationDetails.failureCount
      };
    },
    force: options.force ?? true
  });

  if (activeResourcesQueryKey.value === key && (result.changed || !cached)) {
    applyResourcesResult(result.data);
  }
}

async function loadErrors(options: { background?: boolean; force?: boolean } = {}) {
  const params = {
    ...errorQuery,
    keyword: errorQuery.keyword || undefined,
    module: errorQuery.module || undefined,
    level: errorQuery.level || undefined
  };
  const key = createSmartQueryKey('ops-error-logs', params);
  const cached = getSmartQueryData<OpsErrorLogsPage>(key);

  activeErrorsQueryKey.value = key;

  if (cached) {
    applyErrorLogsResult(cached);
  }

  const result = await refreshSmartQuery({
    key,
    fetcher: () => opsApi.errorLogs(params),
    force: options.force ?? true
  });

  if (activeErrorsQueryKey.value === key && (result.changed || !cached)) {
    applyErrorLogsResult(result.data);
  }
}

async function loadSnapshots(options: { background?: boolean; force?: boolean } = {}) {
  const params = {
    ...snapshotQuery,
    status: snapshotQuery.status || undefined
  };
  const key = createSmartQueryKey('ops-health-snapshots', params);
  const cached = getSmartQueryData<OpsHealthSnapshotsPage>(key);

  activeSnapshotsQueryKey.value = key;

  if (cached) {
    applyHealthSnapshotsResult(cached);
  }

  const result = await refreshSmartQuery({
    key,
    fetcher: () => opsApi.healthSnapshots(params),
    force: options.force ?? true
  });

  if (activeSnapshotsQueryKey.value === key && (result.changed || !cached)) {
    applyHealthSnapshotsResult(result.data);
  }
}

async function loadResourcePlatformAuthorizationDetails(platforms: PlatformInterfaceStatus[]) {
  const platformsWithConfig = platforms.filter((item) =>
    ['configured', 'expiring'].includes(item.authorizationStatus)
  );
  const results = await Promise.allSettled(
    platformsWithConfig.map((item) => opsApi.platformAuthorization(item.platform))
  );

  return {
    failureCount: results.filter((result) => result.status === 'rejected').length,
    details: results
      .filter((result): result is PromiseFulfilledResult<PlatformAuthorizationConfig> => {
        return result.status === 'fulfilled';
      })
      .map((result) => result.value)
  };
}

async function runFullAutomationReadiness() {
  if (fullReadinessRunning.value || smokeInputPlanRunning.value || smokeInputCheckRunning.value)
    return;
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
  )
    return;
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
  if (smokeInputPlanRunning.value || fullReadinessRunning.value || smokeInputInitRunning.value)
    return;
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
  )
    return;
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

function applyCronJobsResult(result: OpsCronJobsPage) {
  cronJobs.value = result.items;
  cronTotal.value = result.total;
}

function applyErrorLogsResult(result: OpsErrorLogsPage) {
  errors.value = result.items;
  errorTotal.value = result.total;
}

function applyHealthSnapshotsResult(result: OpsHealthSnapshotsPage) {
  snapshots.value = result.items;
  snapshotTotal.value = result.total;
}

function applyResourcesResult(result: OpsResourcesResult | OpsComponentStatus[]) {
  if (Array.isArray(result)) {
    resourceRows.value = result;
    appleWebRuntime.value = null;
    appleActionRuntime.value = null;
    appleBalanceRuntime.value = null;
    resourcePlatformStatuses.value = [];
    resourcePlatformAuthorizationDetails.value = [];
    resourcePlatformAuthorizationDetailFailureCount.value = 0;
    return;
  }

  resourceRows.value = result.rows;
  appleWebRuntime.value = result.appleWebRuntime;
  appleActionRuntime.value = result.appleActionRuntime;
  appleBalanceRuntime.value = result.appleBalanceRuntime;
  resourcePlatformStatuses.value = result.platformStatuses;
  resourcePlatformAuthorizationDetails.value = result.platformAuthorizationDetails;
  resourcePlatformAuthorizationDetailFailureCount.value =
    result.platformAuthorizationDetailFailureCount;
}

async function captureSnapshot() {
  capturing.value = true;
  try {
    await opsApi.captureHealthSnapshot();
    ElMessage.success('健康快照已记录');
    invalidateSmartQueries('ops-overview');
    invalidateSmartQueries('ops-health-snapshots');
    invalidateSmartQueries('ops-queue-status');
    await loadOverview();
    if (activeTab.value === 'snapshots') await loadSnapshots();
    if (activeTab.value === 'queue') await loadQueueStatus();
  } finally {
    capturing.value = false;
  }
}

async function testPlatform(platform: string) {
  const result = await opsApi.testPlatformConnection(platform, { syncType: 'test' });
  if (result.status === 'normal') {
    ElMessage.success(result.message);
  } else {
    ElMessage.warning(result.message);
  }
  invalidateSmartQueries('ops-platform-sync');
  await loadPlatformSync();
}

function openGatewayDialog() {
  Object.assign(gatewayForm, {
    subscriptionUrl: '',
    clearSubscription: false
  });
  gatewayDialogVisible.value = true;
  void loadAppleWebGateways({ background: true, force: true });
}

async function saveGatewaySubscription() {
  if (!gatewayForm.clearSubscription && !gatewayForm.subscriptionUrl.trim()) {
    ElMessage.error('请输入订阅 URL');
    return;
  }

  gatewaySaving.value = true;
  try {
    appleGatewayStatus.value = await opsApi.saveAppleWebGatewaySubscription({
      subscriptionUrl: gatewayForm.clearSubscription ? undefined : gatewayForm.subscriptionUrl,
      clearSubscription: gatewayForm.clearSubscription
    });
    invalidateSmartQueries('ops-apple-web-gateways');

    if (gatewayForm.clearSubscription) {
      ElMessage.success('节点订阅已清空');
      gatewayDialogVisible.value = false;
      return;
    }

    gatewayDialogVisible.value = false;
    await syncAppleGateways({
      successMessagePrefix: '节点订阅已保存并同步',
      savedSubscription: true
    });
  } finally {
    gatewaySaving.value = false;
  }
}

async function syncAppleGateways(
  options: { successMessagePrefix?: string; savedSubscription?: boolean } = {}
) {
  gatewaySyncing.value = true;
  try {
    appleGatewayStatus.value = await opsApi.syncAppleWebGateways();
    const prefix = options.successMessagePrefix ?? 'Apple 检查节点已同步';
    const nodeCount = appleGatewayStatus.value.nodeCount;
    ElMessage.info(
      nodeCount
        ? `${prefix}，识别到 ${nodeCount} 个节点；仍需 Apple Worker、出口门禁和生产官网成功证据`
        : `${prefix}，暂无节点；不能当作 Apple 官网 Worker 可用`
    );
    invalidateSmartQueries('ops-apple-web-gateways');
    invalidateSmartQueries('ops-platform-sync');
  } catch (error) {
    const message = getApiErrorMessage(error);
    await loadAppleWebGateways({ background: true, force: true });
    if (options.savedSubscription) {
      ElMessage.warning(`订阅已保存，但同步节点失败：${message}`);
      return;
    }
    ElMessage.error(message);
  } finally {
    gatewaySyncing.value = false;
  }
}

function openErrorDialog() {
  Object.assign(errorForm, {
    level: getDefaultErrorLevel(),
    module: 'ops',
    message: '',
    contextText: '{}'
  });
  errorDialogVisible.value = true;
}

async function createError() {
  let context: Record<string, unknown>;
  try {
    context = JSON.parse(errorForm.contextText) as Record<string, unknown>;
  } catch {
    ElMessage.error('上下文必须是合法 JSON');
    return;
  }
  savingError.value = true;
  try {
    await opsApi.createErrorLog({
      level: errorForm.level,
      module: errorForm.module,
      message: errorForm.message,
      context
    });
    ElMessage.success('错误日志已记录');
    errorDialogVisible.value = false;
    invalidateSmartQueries('ops-error-logs');
    invalidateSmartQueries('ops-overview');
    await loadErrors();
    await loadOverview();
  } finally {
    savingError.value = false;
  }
}

function getComponentStatus(name: string) {
  return overview.value?.components.find((item) => item.name === name)?.status ?? '-';
}

function getComponentMessage(name: string) {
  return overview.value?.components.find((item) => item.name === name)?.message ?? '等待检查';
}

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

function buildFullAutomationReadinessItem(options: {
  key: string;
  title: string;
  loaded: boolean;
  ready: boolean;
  statusLabel?: string;
  tone?: StatusChipTone;
  message: string;
  nextAction: string;
}): FullAutomationReadinessItem {
  if (!options.loaded) {
    return {
      key: options.key,
      title: options.title,
      statusLabel: '等待读取',
      tone: 'neutral',
      message: '等待读取运行时诊断',
      nextAction: '刷新 Worker / 存储 / 磁盘页签。'
    };
  }

  return {
    key: options.key,
    title: options.title,
    statusLabel: options.statusLabel ?? (options.ready ? '已满足' : '待处理'),
    tone: options.tone ?? (options.ready ? 'green' : 'orange'),
    message: options.message || '当前诊断未返回详细说明',
    nextAction: options.ready ? '保持当前配置，并在上线前重新跑严格门禁。' : options.nextAction
  };
}

function getFullReadinessItemStatusLabel(allPrerequisitesReady: boolean) {
  if (fullReadinessResult.value?.ok && fullReadinessResultFromCurrentSession.value)
    return undefined;
  if (fullReadinessResult.value?.ok) return '24小时内上次通过';
  return allPrerequisitesReady ? '待执行' : undefined;
}

function getFullReadinessItemTone(allPrerequisitesReady: boolean): StatusChipTone | undefined {
  if (fullReadinessResult.value?.ok && fullReadinessResultFromCurrentSession.value)
    return undefined;
  if (fullReadinessResult.value?.ok) return 'orange';
  return allPrerequisitesReady ? 'orange' : undefined;
}

function getFullReadinessItemMessage(allPrerequisitesReady: boolean) {
  if (fullReadinessResult.value?.ok && fullReadinessResultFromCurrentSession.value) {
    return `本次严格门禁已通过：${formatDate(fullReadinessResult.value.finishedAt)}`;
  }
  if (fullReadinessResult.value?.ok) {
    return `本浏览器 24 小时内的上次严格门禁通过：${formatDate(fullReadinessResult.value.finishedAt)}；当前配置仍需重新运行确认。`;
  }
  if (allPrerequisitesReady) {
    return '前置配置和证据已满足；仍必须在生产或生产等效环境运行最终严格门禁。';
  }
  return '前置配置或证据仍未满足；不能跳过严格门禁直接宣称全自动。';
}

function getDiagnosticCheck(
  checks: AppleWebRuntimeDiagnosticCheck[] | null | undefined,
  key: string
) {
  return checks?.find((item) => item.key === key);
}

function joinDiagnosticMessages(...messages: Array<string | null | undefined>) {
  const normalized = messages
    .map((message) => message?.trim())
    .filter((message): message is string => Boolean(message));
  return normalized.join('；');
}

function formatFingerprint(value?: string | null) {
  if (!value) return '未生成';
  return value.startsWith('sha256:') ? `sha256:...${value.slice(-8)}` : value;
}

function formatRuntimeCheck(
  checks: AppleWebRuntimeDiagnosticCheck[] | null | undefined,
  key: string
) {
  const check = getDiagnosticCheck(checks, key);
  return check ? `${formatOpsStatus(check.status)}：${check.message}` : '等待读取';
}

function formatOpsStatus(status: OpsHealthStatus | string) {
  if (status === 'normal') return '正常';
  if (status === 'warning') return '需核对';
  if (status === 'error') return '异常';
  if (status === 'critical') return '严重';
  return '未知';
}

function formatWebProxySummary() {
  const runtime = appleWebRuntime.value;
  if (!runtime) return '等待读取';
  const parts = [
    runtime.config.proxyConfigured
      ? `APPLE_WEB_CHECK_PROXY_SERVER=${runtime.config.proxyServerMasked ?? '已配置'}`
      : 'APPLE_WEB_CHECK_PROXY_SERVER=未配置',
    runtime.config.singBoxApiConfigured
      ? `APPLE_WEB_CHECK_SING_BOX_API_URL=${runtime.config.singBoxApiUrlMasked ?? '已配置'}${
          runtime.config.singBoxApiReachable ? '（sing-box API 已连通）' : '（sing-box API 不可达）'
        }`
      : 'APPLE_WEB_CHECK_SING_BOX_API_URL=未配置',
    runtime.config.fallbackGatewayRegions.length
      ? `APPLE_WEB_CHECK_GATEWAY_REGIONS=${runtime.config.fallbackGatewayRegions.join(',')}`
      : 'APPLE_WEB_CHECK_GATEWAY_REGIONS=未配置',
    runtime.config.singBoxConfigExists ? '配置文件存在' : '配置文件未发现'
  ];
  return parts.join(' / ');
}

function formatAppleWebWorkerConsumerSummary() {
  const runtime = appleWebRuntime.value;
  if (!runtime) return '等待读取';
  const workerCheck = getDiagnosticCheck(runtime.checks, 'worker_enabled');
  if (workerCheck?.status === 'error') return '配置异常';
  if (runtime.currentProcessConsumesTasks) {
    return runtime.processRole === 'dedicated_worker' ? '专用 Worker 进程消费' : '当前进程消费';
  }
  if (runtime.dedicatedWorkerEnabled && runtime.workerConsumerConfigured) {
    return '专用 Worker 消费';
  }
  return '未声明消费者';
}

function formatWebProductionEvidence() {
  const evidence = appleWebRuntime.value?.config.productionVerification;
  if (!evidence) return '等待读取生产联调证据';
  if (evidence.verified) {
    return evidence.evidenceSummary ?? '已有当前配置指纹下的 Apple 官网成功证据';
  }
  return '待验收：需要当前配置指纹下带 Apple 官网页面证据的成功任务';
}

function formatActionWorkerConfiguredStatus() {
  const runtime = appleActionRuntime.value;
  if (!runtime) return '等待读取';
  if (runtime.config.productionVerification.verified) return '证据齐全';
  if (!runtime.workerConfigured) return runtime.config.disabledByEnv ? '已禁用' : '未配置';
  if (!runtime.config.argsParseOk) return '配置异常';
  if (runtime.config.usingBuiltInDefault) return '内置默认待验收';
  return '已配置待验收';
}

function formatActionEvidenceCount() {
  const evidence = appleActionRuntime.value?.config.productionVerification;
  if (!evidence) return '等待读取';
  return `${evidence.verifiedTaskCount}/${evidence.requiredTaskCount} 已验收`;
}

function formatBalanceWorkerConfiguredStatus() {
  const runtime = appleBalanceRuntime.value;
  if (!runtime) return '等待读取';
  if (runtime.config.productionVerification.verified) return '证据齐全';
  if (!runtime.workerConfigured) return runtime.config.disabledByEnv ? '已禁用' : '未配置';
  if (!runtime.config.argsParseOk) return '配置异常';
  if (runtime.config.usingBuiltInDefault) return '内置默认待验收';
  return '已配置待验收';
}

function formatBalanceEvidenceStatus() {
  const evidence = appleBalanceRuntime.value?.config.productionVerification;
  if (!evidence) return '等待读取';
  if (!evidence.verified) return '待验收';
  const balanceText = evidence.balance ? `${evidence.balance} ${evidence.currency ?? ''}` : '';
  return balanceText.trim() || '已验收';
}

function formatSessionDirStatus() {
  const runtime = appleWebRuntime.value;
  if (!runtime) return '等待读取';
  if (!runtime.config.sessionDirExists) return '目录未创建';
  return runtime.config.sessionDirWritable ? '可写' : '不可写';
}

function getErrorTone(level: string) {
  if (level === 'fatal' || level === 'error') return 'red';
  if (level === 'warn') return 'orange';
  return 'neutral';
}

function formatErrorLevel(level: string) {
  if (!isOpsErrorLevel(level)) {
    return level;
  }
  return getOpsErrorLevelLabel(level, errorLevelDictionaries.value);
}

function getDefaultErrorLevel() {
  return (
    errorLevelOptions.value.find((option) => option.value === 'error')?.value ??
    errorLevelOptions.value[0]?.value ??
    'error'
  );
}

function getPlatformLabel(platform: string) {
  return (
    {
      telegram: 'Telegram',
      storage: '文件存储',
      automation: '自动化'
    }[platform] ?? platform
  );
}

function getGatewayStatusTone(status: string) {
  if (status === 'available') return 'green';
  if (status === 'unavailable') return 'red';
  return 'neutral';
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

function formatGatewayStatus(status: string) {
  if (status === 'available') return '可用';
  if (status === 'unavailable') return '不可用';
  return '未知';
}

function formatDate(value?: string | null) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '-';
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

function formatCountryCode(countryCode: string | null | undefined) {
  return formatAppleRegionLabel(countryCode);
}
</script>
