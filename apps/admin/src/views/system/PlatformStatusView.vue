<template>
  <PageScaffold
    title="平台连接状态"
    group="平台连接"
    phase="Phase 14"
    description="查看平台配置、授权状态、真实 Ping 检查和业务 API Adapter；业务 API 只有真实外部回执成功才写成功。"
  >
    <template #actions>
      <AppButton @click="() => loadPlatforms({ force: true })">刷新</AppButton>
      <AppButton variant="soft" @click="goCapabilityMatrix">当前设置</AppButton>
      <AppButton variant="soft" :loading="oauthRefreshingAll" @click="refreshExpiringOAuthTokens">
        刷新临期 Token
      </AppButton>
      <AppButton variant="primary" :loading="testingAll" @click="testAllPlatforms">
        检查全部
      </AppButton>
    </template>

    <section class="content-panel" aria-label="平台接口概览">
      <div class="detail-note-grid">
        <div class="detail-note-item">
          <span>平台数量</span>
          <strong>{{ platforms.length }}</strong>
          <span>当前监控对象</span>
        </div>
        <div class="detail-note-item">
          <span>正常</span>
          <strong>{{ normalCount }}</strong>
          <span>状态正常的平台</span>
        </div>
        <div class="detail-note-item">
          <span>异常</span>
          <strong>{{ errorCount }}</strong>
          <span>需要处理的平台</span>
        </div>
        <div class="detail-note-item">
          <span>未配置</span>
          <strong>{{ notConfiguredCount }}</strong>
          <span>授权或配置未完成</span>
        </div>
      </div>
    </section>

    <section class="content-panel">
      <div class="panel-title-row">
        <PanelTitleHelp
          title="平台接口健康台账"
          help="这里看 Telegram、文件存储、自动化服务和已配置 Ping URL 的平台接口是否正常，比如授权有没有过期、同步有没有失败、错误是不是变多了。"
        />
        <div class="inline-actions">
          <StatusChip tone="blue" dot>平台接口</StatusChip>
          <StatusChip :tone="errorCount > 0 ? 'red' : 'green'" dot>
            {{ errorCount > 0 ? `异常 ${errorCount}` : '接口稳定' }}
          </StatusChip>
        </div>
      </div>

      <TableToolbar
        v-model:keyword="query.keyword"
        v-model:status="query.status"
        v-model:visible-columns="visibleColumns"
        v-model:saved-view-id="savedViewId"
        :column-options="columnOptions"
        :status-options="healthStatusOptions"
        :saved-views="savedViews"
        :filter-chips="filterChips"
        :show-date-shortcut="false"
        :show-primary="false"
        placeholder="搜索平台、说明、失败原因"
        @search="handleSearch"
        @refresh="() => loadPlatforms({ force: true })"
        @clear-filters="clearFilters"
        @remove-filter="removeFilter"
        @save-view="saveTableView"
        @apply-view="applySavedView"
        @export="showExportMessage"
      >
        <template #filters>
          <el-select
            v-model="query.authorizationStatus"
            class="table-toolbar__select"
            clearable
            placeholder="授权"
            @change="handleSearch"
          >
            <el-option
              v-for="option in authorizationStatusOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </template>
      </TableToolbar>

      <ListRequestError
        v-if="platformsLoadError && platformRows.length"
        title="平台接口状态刷新失败"
        :message="platformsLoadError"
        @retry="() => loadPlatforms({ force: true })"
      />

      <el-table
        v-loading="loading"
        class="desktop-data-table"
        :data="platformRows"
        :size="tableSize"
        row-key="platform"
        @sort-change="handleSortChange"
      >
        <template #empty>
          <ListRequestError
            v-if="platformsLoadError"
            title="平台接口状态加载失败"
            :message="platformsLoadError"
            @retry="() => loadPlatforms({ force: true })"
          />
          <div v-else class="apple-core-empty-state">
            <strong>暂无平台接口状态</strong>
            <span>可以清空筛选，或到平台授权配置中检查配置状态。</span>
            <div class="apple-core-empty-state__actions">
              <AppButton variant="soft" @click="clearFilters">清空筛选</AppButton>
            </div>
          </div>
        </template>
        <el-table-column
          v-if="isColumnVisible('platform')"
          label="平台"
          prop="platform"
          min-width="160"
          sortable="custom"
        >
          <template #default="{ row }">
            <strong>{{ row.displayName }}</strong>
            <div class="muted-block">{{ row.platform }}</div>
          </template>
        </el-table-column>
        <el-table-column
          v-if="isColumnVisible('status')"
          label="状态"
          prop="status"
          width="110"
          sortable="custom"
        >
          <template #default="{ row }">
            <StatusChip :tone="getHealthTone(row.status)" dot>
              {{ getHealthLabel(row.status) }}
            </StatusChip>
          </template>
        </el-table-column>
        <el-table-column
          v-if="isColumnVisible('authorizationStatus')"
          label="授权"
          prop="authorizationStatus"
          width="120"
          sortable="custom"
        >
          <template #default="{ row }">
            <StatusChip :tone="getAuthorizationTone(row.authorizationStatus)" dot>
              {{ getAuthorizationLabel(row.authorizationStatus) }}
            </StatusChip>
          </template>
        </el-table-column>
        <el-table-column
          v-if="isColumnVisible('tokenExpiresAt')"
          label="Token 有效期"
          prop="tokenExpiresAt"
          width="160"
          sortable="custom"
        >
          <template #default="{ row }">{{ formatDate(row.tokenExpiresAt) }}</template>
        </el-table-column>
        <el-table-column
          v-if="isColumnVisible('lastSyncAt')"
          label="最近同步"
          prop="lastSyncAt"
          width="180"
          sortable="custom"
        >
          <template #default="{ row }">{{ formatDate(row.lastSyncAt) }}</template>
        </el-table-column>
        <el-table-column
          v-if="isColumnVisible('requestCount')"
          label="调用次数"
          width="100"
          prop="requestCount"
          sortable="custom"
        />
        <el-table-column
          v-if="isColumnVisible('errorRate')"
          label="错误率"
          width="100"
          prop="errorRate"
          sortable="custom"
        >
          <template #default="{ row }">{{ formatErrorRate(row.errorRate) }}</template>
        </el-table-column>
        <el-table-column
          v-if="isColumnVisible('failedRequestCount')"
          label="失败请求"
          width="100"
          prop="failedRequestCount"
          sortable="custom"
        />
        <el-table-column
          v-if="isColumnVisible('failureLogCount')"
          label="失败日志"
          width="100"
          prop="failureLogCount"
          sortable="custom"
        />
        <el-table-column
          v-if="isColumnVisible('lastFailureAt')"
          label="最近失败时间"
          width="180"
          prop="lastFailureAt"
          sortable="custom"
        >
          <template #default="{ row }">{{ formatDate(row.lastFailureAt) }}</template>
        </el-table-column>
        <el-table-column
          v-if="isColumnVisible('retryLogCount')"
          label="重试记录"
          width="100"
          prop="retryLogCount"
          sortable="custom"
        />
        <el-table-column
          v-if="isColumnVisible('lastRetryAt')"
          label="最近重试"
          width="180"
          prop="lastRetryAt"
          sortable="custom"
        >
          <template #default="{ row }">{{ formatDate(row.lastRetryAt) }}</template>
        </el-table-column>
        <el-table-column
          v-if="isColumnVisible('lastFailureReason')"
          label="最近失败"
          min-width="260"
          prop="lastFailureReason"
          show-overflow-tooltip
        />
        <el-table-column
          v-if="isColumnVisible('message')"
          label="说明"
          min-width="260"
          prop="message"
          show-overflow-tooltip
        />
        <el-table-column label="操作" width="210" fixed="right">
          <template #default="{ row }">
            <AppButton
              size="small"
              variant="ghost"
              :disabled="!row.canTestConnection"
              :loading="testingPlatform === row.platform"
              @click="testPlatform(row)"
            >
              检查
            </AppButton>
            <AppButton
              size="small"
              variant="ghost"
              :disabled="!row.canReauthorize"
              :loading="reauthorizingPlatform === row.platform"
              @click="startOAuthFromRow(row)"
            >
              授权
            </AppButton>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="platformRows.length" class="mobile-record-list" aria-label="平台接口状态移动列表">
        <article
          v-for="platform in platformRows"
          :key="platform.platform"
          class="mobile-record-card"
        >
          <div class="mobile-record-card__head">
            <div class="mobile-record-card__title">
              <strong>{{ platform.displayName }}</strong>
              <span>{{ platform.platform }} · {{ platform.message }}</span>
            </div>
            <StatusChip :tone="getHealthTone(platform.status)" dot>
              {{ getHealthLabel(platform.status) }}
            </StatusChip>
          </div>

          <div class="mobile-record-card__stats">
            <div>
              <span>授权</span>
              <strong>{{ getAuthorizationLabel(platform.authorizationStatus) }}</strong>
            </div>
            <div>
              <span>错误率</span>
              <strong>{{ formatErrorRate(platform.errorRate) }}</strong>
            </div>
            <div>
              <span>调用次数</span>
              <strong>{{ platform.requestCount }}</strong>
            </div>
          </div>

          <div class="mobile-record-card__meta">
            <div>
              <span>Token 有效期</span>
              <strong>{{ formatDate(platform.tokenExpiresAt) }}</strong>
            </div>
            <div>
              <span>最近失败</span>
              <strong>{{ platform.lastFailureReason || '-' }}</strong>
            </div>
          </div>

          <div class="mobile-record-card__chips">
            <StatusChip :tone="getAuthorizationTone(platform.authorizationStatus)" dot>
              {{ getAuthorizationLabel(platform.authorizationStatus) }}
            </StatusChip>
            <StatusChip tone="blue">最近同步 {{ formatDate(platform.lastSyncAt) }}</StatusChip>
          </div>

          <div class="mobile-record-card__actions">
            <AppButton
              size="small"
              variant="ghost"
              :disabled="!platform.canTestConnection"
              :loading="testingPlatform === platform.platform"
              @click="testPlatform(platform)"
            >
              检查
            </AppButton>
            <AppButton
              size="small"
              variant="soft"
              :disabled="!platform.canReauthorize"
              :loading="reauthorizingPlatform === platform.platform"
              @click="startOAuthFromRow(platform)"
            >
              授权
            </AppButton>
          </div>
        </article>
      </div>

      <div
        v-else-if="platformsLoadError"
        class="mobile-record-list"
        aria-label="平台接口状态加载失败"
      >
        <ListRequestError
          title="平台接口状态加载失败"
          :message="platformsLoadError"
          @retry="() => loadPlatforms({ force: true })"
        />
      </div>

      <div v-else class="mobile-record-list">
        <div class="apple-core-empty-state">
          <strong>暂无平台接口状态</strong>
          <span>可以清空筛选或刷新平台接口状态后重新查看。</span>
          <div class="apple-core-empty-state__actions">
            <AppButton variant="soft" @click="clearFilters">清空筛选</AppButton>
            <AppButton variant="primary" :loading="loading" @click="() => loadPlatforms()">
              刷新
            </AppButton>
          </div>
        </div>
      </div>
    </section>

    <el-dialog
      v-model="authorizationDialogVisible"
      :title="`${authorizationPlatform?.displayName ?? ''}授权配置`"
      width="min(760px, calc(100vw - 24px))"
      destroy-on-close
    >
      <el-skeleton v-if="authorizationLoading" :rows="5" animated />
      <el-form v-else label-position="top">
        <div class="apple-core-alert apple-core-alert--orange auth-alert">
          <StatusChip tone="orange">敏感</StatusChip>
          <div>
            <strong>敏感字段只支持重新填写，不会回显历史明文</strong>
            <p>
              OAuth 回调和 Token 刷新会真实请求平台；配置真实 Ping URL 后，检查会按门禁请求平台
              API。
            </p>
          </div>
        </div>
        <div v-if="authorizationConfig" class="auth-summary">
          <StatusChip :tone="authorizationConfig.configured ? 'blue' : 'orange'" dot>
            {{ authorizationConfig.configured ? '已保存配置' : '未保存授权配置' }}
          </StatusChip>
          <span>App Key 尾号：{{ authorizationConfig.appKeyTail || '-' }}</span>
          <span>Access Token 尾号：{{ authorizationConfig.accessTokenTail || '-' }}</span>
          <span>Refresh Token 尾号：{{ authorizationConfig.refreshTokenTail || '-' }}</span>
          <span>Ping URL：{{ authorizationConfig.apiPingUrl ? '已填写' : '未填写' }}</span>
          <span>业务 API：{{ authorizationConfig.businessApiUrl ? '已填写' : '未填写' }}</span>
          <span>业务方法：{{ authorizationConfig.businessApiMethod }}</span>
          <span>业务模板：{{ authorizationConfig.businessApiOperations.length }}</span>
          <span
            >必需操作：{{
              getBusinessApiOperationCodesText(authorizationConfig.businessApiRequiredOperations)
            }}</span
          >
          <span
            >缺少操作：{{
              getBusinessApiOperationCodesText(
                authorizationConfig.businessApiMissingRequiredOperations
              )
            }}</span
          >
          <span>API 签名：{{ getApiSignatureLabel(authorizationConfig.apiSignatureMode) }}</span>
          <span
            >回调验签：{{ getApiSignatureLabel(authorizationConfig.callbackSignatureMode) }}</span
          >
        </div>
        <div
          v-if="authorizationConfig?.businessApiMissingRequiredOperations.length"
          class="apple-core-alert apple-core-alert--orange auth-alert"
        >
          <StatusChip tone="orange">缺必需操作</StatusChip>
          <div>
            <strong>当前平台还不能声明订单、发货、退款业务 API 全部联调</strong>
            <p>
              还缺
              {{
                getBusinessApiOperationCodesText(
                  authorizationConfig.businessApiMissingRequiredOperations
                )
              }}
              操作模板；请按真实平台文档补齐并逐项跑真实业务 API smoke。
            </p>
          </div>
        </div>
        <div v-if="businessApiOperationEvidenceItems.length" class="business-api-evidence-panel">
          <div class="business-api-evidence-panel__head">
            <strong>业务 API 联调证据</strong>
            <span
              >只统计当前模板/鉴权/签名指纹下的真实请求成功日志，且必须带回执成功证据；配置保存、旧日志和重复拦截不算已联调。</span
            >
          </div>
          <div class="business-api-evidence-list">
            <div
              v-for="item in businessApiOperationEvidenceItems"
              :key="`${item.operationSource}:${item.operationCode}:${item.syncType}`"
              class="business-api-evidence-item"
            >
              <StatusChip :tone="item.verified ? 'green' : 'orange'" dot>
                {{ item.verified ? '已联调' : '待联调' }}
              </StatusChip>
              <div>
                <strong>{{ getBusinessApiEvidenceTitle(item) }}</strong>
                <span>{{ item.operationCode }} / {{ item.syncType }}</span>
              </div>
              <div>
                <span>最近成功</span>
                <strong>{{ formatDate(item.lastSuccessAt) }}</strong>
              </div>
              <div>
                <span>HTTP / 耗时</span>
                <strong>{{ getBusinessApiEvidenceHttpText(item) }}</strong>
              </div>
              <div>
                <span>回执证据</span>
                <strong>{{ getBusinessApiEvidenceReceiptText(item) }}</strong>
              </div>
              <div>
                <span>请求 / 日志</span>
                <strong>{{ getBusinessApiEvidenceLogText(item) }}</strong>
              </div>
              <div>
                <span>配置指纹</span>
                <strong>{{ getBusinessApiEvidenceFingerprintText(item) }}</strong>
              </div>
            </div>
          </div>
        </div>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="授权方式"
              purpose="说明这个平台接口使用哪种授权模式，系统会按所选方式保存和校验 Token。"
              example="开放平台 OAuth 选 OAuth；手工托管 Token 选手工 Token。"
            />
          </template>
          <el-select v-model="authorizationForm.authMode" class="full-width">
            <el-option
              v-for="option in authorizationModeOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="店铺/账号名称"
              purpose="记录这组平台授权属于哪个店铺或账号，避免多个店铺混用。"
              example="可以填主账号、企业账号、通知服务账号。"
            />
          </template>
          <el-input v-model.trim="authorizationForm.shopName" placeholder="例如：通知服务账号" />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="App Key"
              purpose="平台开放应用的公开标识，会加密托管，编辑时不填表示保留原配置。"
              example="从对应外部服务后台复制 App Key。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.appKey"
            placeholder="不填写则保留原配置"
            show-password
          />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="App Secret"
              purpose="平台开放应用的密钥，属于敏感信息，会加密保存且不会回显明文。"
              example="从开放平台复制完整 Secret；只改其他字段时这里留空。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.appSecret"
            placeholder="不填写则保留原配置"
            show-password
          />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="Access Token"
              purpose="平台接口调用凭证，会加密保存；真实同步订单或发货要等平台 Adapter 接入。"
              example="手工托管时粘贴当前有效 Token；不更新 Token 就留空。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.accessToken"
            placeholder="不填写则保留原配置"
            show-password
          />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="Refresh Token"
              purpose="用于刷新 Access Token 的长期凭证，属于敏感信息，会加密保存。"
              example="平台提供 refresh token 时填写；不提供可留空。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.refreshToken"
            placeholder="不填写则保留原配置"
            show-password
          />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="Token 有效期"
              purpose="记录 Access Token 到什么时候失效；配置检查和批量刷新会在临期时尝试真实刷新。"
              example="按 ISO 时间填写，如 2026-07-01T00:00:00.000Z。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.tokenExpiresAt"
            placeholder="例如：2026-07-01T00:00:00.000Z"
          />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="真实 Ping URL"
              purpose="用于配置检查或业务 API 联调前的真实 Ping；不配置时不会冒充平台业务 API 已接通。"
              example="填写平台文档提供的店铺信息、账号信息或健康检查接口；示例域名会被后端拦截。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.apiPingUrl"
            placeholder="例如：https://open.example.com/api/ping"
          />
        </el-form-item>
        <div class="form-grid">
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="Ping 方法"
                purpose="决定真实检查平台接口时使用 GET 还是 POST。"
                example="平台只支持 POST 检查时选择 POST。"
              />
            </template>
            <el-select v-model="authorizationForm.apiPingMethod" class="full-width">
              <el-option
                v-for="option in apiPingMethodOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="API 鉴权"
                purpose="决定真实 Ping 时如何携带已加密保存的 Access Token。"
                example="OAuth 平台通常选 Bearer；API Key 平台通常选 x-api-key。"
              />
            </template>
            <el-select v-model="authorizationForm.apiAuthMode" class="full-width">
              <el-option
                v-for="option in apiAuthModeOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="业务 API URL"
              purpose="用于真实调用外部平台订单、发货或退款等业务接口；不配置时不会冒充业务 API 已接通。"
              example="填写平台文档里的业务接口地址，例如订单查询、发货回传或退款查询接口；示例域名不能执行。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.businessApiUrl"
            placeholder="例如：https://open.example.com/api/orders/sync"
          />
        </el-form-item>
        <div class="form-grid">
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="业务 API 方法"
                purpose="决定真实调用业务接口时使用的 HTTP 方法。"
                example="订单查询常用 GET/POST，发货回传常用 POST。"
              />
            </template>
            <el-select v-model="authorizationForm.businessApiMethod" class="full-width">
              <el-option
                v-for="option in businessApiMethodOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="业务日志类型"
                purpose="写入平台同步日志的类型，用来区分订单同步、发货回传、退款处理等真实调用。"
                example="例如 order_sync、delivery_push、refund_query。"
              />
            </template>
            <el-input
              v-model.trim="authorizationForm.businessApiSyncType"
              placeholder="默认 platform_business_api"
            />
          </el-form-item>
        </div>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="业务操作模板"
              purpose="配置多个真实业务 API 操作，调用时可选择订单同步、发货回传或退款查询等不同接口，也可配置 URL、payload、请求头、幂等键和回执字段映射；模板变量缺失会在请求外部平台前失败，没有成功回执证据的 HTTP 200 也不会算成功。"
              example='JSON 数组，例如 [{"code":"order_sync","method":"POST","url":"https://open.example.com/orders/{{payload.orderId}}","syncType":"order_sync","idempotencyKeyTemplate":"order_sync:{{payload.orderId}}","payloadTemplate":{"order_no":"{{payload.orderId}}"},"requestHeadersTemplate":{"x-app-key":"{{appKey}}","x-shop-name":"{{shopName}}"},"responseSuccessPath":"data.success","responseSuccessValues":["true"]}]；open.example.com 只能作为草稿示例。'
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.businessApiOperationsText"
            type="textarea"
            :rows="5"
            placeholder='[{"code":"order_sync","name":"订单同步","method":"POST","url":"https://open.example.com/orders/{{payload.orderId}}","syncType":"order_sync","idempotencyKeyTemplate":"order_sync:{{payload.orderId}}","payloadTemplate":{"order_no":"{{payload.orderId}}"},"requestHeadersTemplate":{"x-app-key":"{{appKey}}"},"responseCodePath":"code","responseSuccessCodes":["0"]}]'
          />
          <div class="business-template-actions">
            <AppButton
              type="button"
              size="small"
              variant="soft"
              @click="fillBusinessApiPresetTemplates"
            >
              填入标准模板
            </AppButton>
            <span
              >补齐订单同步、发货回传、退款查询和幂等键模板；示例 URL 和缺失变量都会被拦截。</span
            >
          </div>
        </el-form-item>
        <div class="form-grid">
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="API 签名"
                purpose="决定真实 Ping 时是否用 App Secret 生成请求签名。"
                example="平台要求 HMAC-SHA256 签名时选择 HMAC-SHA256，并确保 App Secret 已保存。"
              />
            </template>
            <el-select v-model="authorizationForm.apiSignatureMode" class="full-width">
              <el-option
                v-for="option in apiSignatureModeOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="签名头名"
                purpose="平台接收 HMAC 签名的 Header 名称。"
                example="常见为 x-signature、x-open-signature。"
              />
            </template>
            <el-input
              v-model.trim="authorizationForm.apiSignatureHeader"
              :disabled="authorizationForm.apiSignatureMode === 'none'"
              placeholder="x-signature"
            />
          </el-form-item>
        </div>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="时间戳头名"
              purpose="平台接收请求时间戳的 Header 名称，会和签名一起发送。"
              example="常见为 x-timestamp、x-open-timestamp。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.apiTimestampHeader"
            :disabled="authorizationForm.apiSignatureMode === 'none'"
            placeholder="x-timestamp"
          />
        </el-form-item>
        <div class="form-grid">
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="签名摘要格式"
                purpose="决定 HMAC-SHA256 结果写入签名头时使用 hex 还是 base64。"
                example="大多数开放平台使用 hex；少数平台文档要求 base64。"
              />
            </template>
            <el-select
              v-model="authorizationForm.apiSignatureDigestEncoding"
              class="full-width"
              :disabled="authorizationForm.apiSignatureMode === 'none'"
            >
              <el-option
                v-for="option in apiSignatureDigestEncodingOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="签名原文模板"
              purpose="按平台文档配置 HMAC 签名前的原文；留空时使用内置 method、pathWithQuery、timestamp、bodyHash 四段式签名。"
              example="可用变量：{{method}}、{{pathWithQuery}}、{{timestamp}}、{{body}}、{{bodyHash}}、{{bodyHashBase64}}、{{platform}}、{{operation}}、{{syncType}}。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.apiSignaturePayloadTemplate"
            type="textarea"
            :rows="3"
            :disabled="authorizationForm.apiSignatureMode === 'none'"
            placeholder="{{method}}\n{{pathWithQuery}}\n{{timestamp}}\n{{bodyHash}}"
          />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="授权范围"
              purpose="记录平台允许这组凭证访问哪些接口能力。"
              example="多个范围用英文逗号分隔，如 order.read,delivery.write。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.scopesText"
            placeholder="多个范围用英文逗号分隔，例如 order.read,delivery.write"
          />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="授权地址"
              purpose="OAuth 授权跳转地址，用于发起平台授权。"
              example="填写平台文档里的 authorize URL；示例域名只能作为草稿，发起 OAuth 时会被拦截。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.authorizationUrl"
            placeholder="例如：https://open.example.com/oauth/authorize"
          />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="Token 地址"
              purpose="OAuth 使用授权码换取 Token 的接口地址；回调成功后会加密保存 Token。"
              example="填写平台文档里的 token URL；示例域名只能作为草稿，换 Token 或刷新 Token 时会被拦截。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.tokenUrl"
            placeholder="例如：https://open.example.com/oauth/token"
          />
        </el-form-item>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="回调地址"
              purpose="平台授权完成后跳回系统的地址。"
              example="不确定就留空使用后端默认回调；自定义域名上线后再填写正式回调。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.redirectUri"
            placeholder="不填写则使用后端默认回调地址"
          />
        </el-form-item>
        <div class="form-grid">
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="回调验签"
                purpose="决定 OAuth 回调进入换 Token 前是否必须通过 HMAC-SHA256 验签。"
                example="平台回调支持签名时选择 HMAC-SHA256，并确保 App Secret 已保存。"
              />
            </template>
            <el-select v-model="authorizationForm.callbackSignatureMode" class="full-width">
              <el-option
                v-for="option in apiSignatureModeOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="签名来源"
                purpose="说明平台把回调签名放在 Header 还是 Query 参数里。"
                example="例如 Header: x-oauth-signature，或 Query: sign。"
              />
            </template>
            <el-select
              v-model="authorizationForm.callbackSignatureLocation"
              class="full-width"
              :disabled="authorizationForm.callbackSignatureMode === 'none'"
            >
              <el-option
                v-for="option in callbackSignatureLocationOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="回调签名名"
                purpose="平台传入 OAuth 回调签名的 Header 名或 Query 参数名。"
                example="Header 常见 x-oauth-signature；Query 常见 sign。"
              />
            </template>
            <el-input
              v-model.trim="authorizationForm.callbackSignatureName"
              :disabled="authorizationForm.callbackSignatureMode === 'none'"
              placeholder="x-oauth-signature"
            />
          </el-form-item>
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="回调时间戳名"
                purpose="平台传入 OAuth 回调时间戳的 Header 名或 Query 参数名。"
                example="Header 常见 x-oauth-timestamp；Query 常见 timestamp。"
              />
            </template>
            <el-input
              v-model.trim="authorizationForm.callbackTimestampName"
              :disabled="authorizationForm.callbackSignatureMode === 'none'"
              placeholder="x-oauth-timestamp"
            />
          </el-form-item>
        </div>
        <el-form-item>
          <template #label>
            <FieldHelpLabel
              label="Client ID 参数名"
              purpose="平台授权 URL 中客户端标识参数的名字。"
              example="多数平台是 client_id，部分平台可能叫 app_key。"
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.clientIdParam"
            placeholder="默认 client_id，部分平台可能是 app_key"
          />
        </el-form-item>
        <el-checkbox v-model="authorizationForm.clearSecrets">
          清空已保存的 App Key / Secret / Token
        </el-checkbox>
        <el-form-item v-if="businessApiOperationOptions.length" class="call-operation-field">
          <template #label>
            <FieldHelpLabel
              label="调用操作"
              purpose="选择本次真实业务 API 调用使用哪个已保存的业务接口配置。"
              example="默认业务 API 使用上面的单 URL；模板操作使用业务操作模板里的 URL。"
            />
          </template>
          <el-select v-model="authorizationForm.businessApiOperationCode" class="full-width">
            <el-option
              v-for="option in businessApiOperationOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-if="businessApiOperationOptions.length">
          <template #label>
            <FieldHelpLabel
              label="联调 Payload"
              purpose="本次真实业务 API 调用发送给模板的 payload 数据；必须填写平台文档要求的真实测试订单、发货或退款字段。"
              example='例如 {"orderId":"真实测试订单号","deliveryContent":"测试发货内容","refundNo":"真实退款单号"}。'
            />
          </template>
          <el-input
            v-model.trim="authorizationForm.businessApiPayloadText"
            type="textarea"
            :rows="6"
            placeholder='{"orderId":"","buyerId":"","skuCode":"","deliveryContent":"","trackingNo":"","refundNo":""}'
          />
          <div class="business-template-actions">
            <AppButton
              type="button"
              size="small"
              variant="soft"
              @click="fillBusinessApiCallPayload"
            >
              填入联调字段
            </AppButton>
            <span>请把空值替换为平台沙箱或测试订单里的真实参数。</span>
          </div>
        </el-form-item>
        <div v-if="businessApiOperationOptions.length" class="form-grid">
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="幂等键"
                purpose="可选；未填写时使用操作模板里的 idempotencyKeyTemplate。重复成功幂等键会在请求外部平台前被拦截。"
                example="例如 delivery_push:真实测试订单号。"
              />
            </template>
            <el-input
              v-model.trim="authorizationForm.businessApiIdempotencyKey"
              placeholder="不填写则使用操作模板"
            />
          </el-form-item>
          <el-form-item>
            <template #label>
              <FieldHelpLabel
                label="联调 Metadata"
                purpose="本次调用附加的 metadata，只写入平台同步日志或模板变量，不会作为默认业务请求体发送。"
                example='例如 {"requestId":"本次联调编号","source":"admin_platform_status"}。'
              />
            </template>
            <el-input
              v-model.trim="authorizationForm.businessApiMetadataText"
              type="textarea"
              :rows="3"
              placeholder='{"requestId":"","source":"admin_platform_status"}'
            />
          </el-form-item>
        </div>
        <div v-if="lastBusinessApiResult" class="business-api-result-panel">
          <div class="business-api-result-panel__head">
            <StatusChip :tone="getHealthTone(lastBusinessApiResult.status)" dot>
              {{ getHealthLabel(lastBusinessApiResult.status) }}
            </StatusChip>
            <strong>最近业务 API 联调结果</strong>
          </div>
          <div class="business-api-result-grid">
            <div>
              <span>操作</span>
              <strong>{{ lastBusinessApiResult.operation || '-' }}</strong>
            </div>
            <div>
              <span>日志类型</span>
              <strong>{{ lastBusinessApiResult.syncType }}</strong>
            </div>
            <div>
              <span>HTTP</span>
              <strong>{{ lastBusinessApiResult.httpStatus ?? '-' }}</strong>
            </div>
            <div>
              <span>耗时</span>
              <strong>
                {{
                  lastBusinessApiResult.latencyMs === null ||
                  lastBusinessApiResult.latencyMs === undefined
                    ? '-'
                    : `${lastBusinessApiResult.latencyMs}ms`
                }}
              </strong>
            </div>
            <div>
              <span>请求次数</span>
              <strong>{{ lastBusinessApiResult.log.requestCount }}</strong>
            </div>
            <div>
              <span>外部请求</span>
              <strong>{{ businessApiExternalRequestText }}</strong>
            </div>
            <div>
              <span>记录时间</span>
              <strong>
                {{
                  formatDate(
                    lastBusinessApiResult.log.finishedAt || lastBusinessApiResult.log.createdAt
                  )
                }}
              </strong>
            </div>
            <div>
              <span>失败原因</span>
              <strong>{{ getBusinessApiResultMetadataText('reason') }}</strong>
            </div>
            <div>
              <span>幂等尾号</span>
              <strong>{{ getBusinessApiResultMetadataText('idempotencyKeyTail') }}</strong>
            </div>
          </div>
          <p>{{ lastBusinessApiResult.message }}</p>
          <div v-if="lastBusinessApiResult.log.errorMessage" class="muted-block">
            {{ lastBusinessApiResult.log.errorMessage }}
          </div>
          <div class="muted-block">日志 ID：{{ lastBusinessApiResult.log.id }}</div>
        </div>
      </el-form>
      <template #footer>
        <AppButton @click="authorizationDialogVisible = false">取消</AppButton>
        <AppButton
          variant="soft"
          :loading="oauthStarting"
          :disabled="authorizationForm.authMode !== 'oauth'"
          @click="startOAuth"
        >
          发起 OAuth
        </AppButton>
        <AppButton
          variant="soft"
          :loading="oauthRefreshing"
          :disabled="!canRefreshOAuthToken"
          @click="refreshOAuthToken"
        >
          刷新 Token
        </AppButton>
        <AppButton
          variant="soft"
          :loading="businessApiCalling"
          :disabled="businessApiOperationOptions.length === 0"
          @click="callBusinessApi"
        >
          调用业务 API
        </AppButton>
        <AppButton variant="primary" :loading="authorizationSaving" @click="saveAuthorization">
          保存配置
        </AppButton>
      </template>
    </el-dialog>
  </PageScaffold>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus';
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { dataCenterApi, opsApi, userTableViewsApi } from '@/api/system';
import type { DataDictionaryQuery } from '@/api/system';
import AppButton from '@/components/ui/AppButton.vue';
import FieldHelpLabel from '@/components/ui/FieldHelpLabel.vue';
import ListRequestError from '@/components/ui/ListRequestError.vue';
import PageScaffold from '@/components/ui/PageScaffold.vue';
import PanelTitleHelp from '@/components/ui/PanelTitleHelp.vue';
import StatusChip from '@/components/ui/StatusChip.vue';
import TableToolbar from '@/components/ui/TableToolbar.vue';
import { usePageRefresh } from '@/composables/pageRefresh';
import { onRealtimeQueryInvalidated } from '@/realtime/realtimeQueryEvents';
import type {
  DataDictionary,
  OpsHealthStatus,
  PlatformApiAuthMode,
  PlatformApiPingMethod,
  PlatformApiSignatureDigestEncoding,
  PlatformApiSignatureMode,
  PlatformAuthorizationConfig,
  PlatformAuthorizationStatus,
  PlatformBusinessApiMethod,
  PlatformBusinessApiOperationEvidence,
  PlatformBusinessApiOperation,
  PlatformBusinessApiResult,
  PlatformCallbackSignatureLocation,
  PlatformInterfaceStatus,
  PlatformSyncLog,
  TableDensity,
  UserTableView
} from '@/types/system';
import { PLATFORM_AUTH_MODE_DICTIONARY_GROUP } from '@/config/quickSettings';
import { exportRowsToCsv } from '@/utils/exportCsv';
import { getLoadErrorMessage } from '@/utils/loadErrorMessage';
import { createSmartQueryKey, getSmartQueryData, refreshSmartQuery } from '@/utils/smartQuery';
import { buildPlatformAuthModeOptions } from '@/utils/systemQuickOptions';

const tableKey = 'ops_platform_interface_status';
const router = useRouter();
const healthStatusOptions = [
  { label: '正常', value: 'normal' },
  { label: '警告', value: 'warning' },
  { label: '异常', value: 'error' },
  { label: '严重', value: 'critical' },
  { label: '未知', value: 'unknown' }
];
const authorizationStatusOptions = [
  { label: '已保存配置', value: 'configured' },
  { label: '即将过期', value: 'expiring' },
  { label: '已过期', value: 'expired' },
  { label: '未配置', value: 'not_configured' },
  { label: '无需授权', value: 'not_required' },
  { label: '未知', value: 'unknown' }
];
const authorizationModeDictionaries = ref<DataDictionary[]>([]);
const authorizationModeOptions = computed(() =>
  buildPlatformAuthModeOptions(authorizationModeDictionaries.value)
);
const apiAuthModeOptions = [
  { label: 'Bearer Token', value: 'bearer' },
  { label: 'x-api-key', value: 'x_api_key' },
  { label: '无需鉴权', value: 'none' }
] as const;
const apiPingMethodOptions = [
  { label: 'GET', value: 'GET' },
  { label: 'POST', value: 'POST' }
] as const;
const businessApiMethodOptions = [
  { label: 'GET', value: 'GET' },
  { label: 'POST', value: 'POST' },
  { label: 'PUT', value: 'PUT' },
  { label: 'PATCH', value: 'PATCH' },
  { label: 'DELETE', value: 'DELETE' }
] as const;
const businessApiOperationPresets: PlatformBusinessApiOperation[] = [
  {
    code: 'order_sync',
    name: '订单同步',
    method: 'POST',
    url: 'https://open.example.com/api/orders/sync',
    syncType: 'order_sync',
    idempotencyKeyTemplate: 'order_sync:{{payload.orderId}}',
    payloadTemplate: {
      order_no: '{{payload.orderId}}',
      buyer_id: '{{payload.buyerId}}',
      sku_code: '{{payload.skuCode}}',
      requested_at: '{{now}}'
    },
    responseSuccessPath: null,
    responseSuccessValues: [],
    responseFailureValues: [],
    responseCodePath: 'code',
    responseSuccessCodes: ['0', '200'],
    responseFailureCodes: [],
    responseMessagePath: 'message'
  },
  {
    code: 'delivery_push',
    name: '发货回传',
    method: 'POST',
    url: 'https://open.example.com/api/delivery/push',
    syncType: 'delivery_push',
    idempotencyKeyTemplate: 'delivery_push:{{payload.orderId}}',
    payloadTemplate: {
      order_no: '{{payload.orderId}}',
      delivery_content: '{{payload.deliveryContent}}',
      tracking_no: '{{payload.trackingNo}}',
      delivered_at: '{{now}}'
    },
    responseSuccessPath: null,
    responseSuccessValues: [],
    responseFailureValues: [],
    responseCodePath: 'code',
    responseSuccessCodes: ['0', '200'],
    responseFailureCodes: [],
    responseMessagePath: 'message'
  },
  {
    code: 'refund_query',
    name: '退款查询',
    method: 'POST',
    url: 'https://open.example.com/api/refunds/query',
    syncType: 'refund_query',
    idempotencyKeyTemplate: 'refund_query:{{payload.refundNo}}',
    payloadTemplate: {
      order_no: '{{payload.orderId}}',
      refund_no: '{{payload.refundNo}}',
      requested_at: '{{now}}'
    },
    responseSuccessPath: null,
    responseSuccessValues: [],
    responseFailureValues: [],
    responseCodePath: 'code',
    responseSuccessCodes: ['0', '200'],
    responseFailureCodes: [],
    responseMessagePath: 'message'
  }
];
const apiSignatureModeOptions = [
  { label: '不签名', value: 'none' },
  { label: 'HMAC-SHA256', value: 'hmac_sha256' }
] as const;
const apiSignatureDigestEncodingOptions = [
  { label: 'Hex', value: 'hex' },
  { label: 'Base64', value: 'base64' }
] as const;
const callbackSignatureLocationOptions = [
  { label: 'Header', value: 'header' },
  { label: 'Query', value: 'query' }
] as const;
function getDefaultPlatformAuthMode() {
  return authorizationModeOptions.value[0]?.value ?? 'oauth';
}
const columnOptions = [
  { label: '平台', value: 'platform', required: true },
  { label: '状态', value: 'status' },
  { label: '授权', value: 'authorizationStatus' },
  { label: 'Token 有效期', value: 'tokenExpiresAt' },
  { label: '最近同步', value: 'lastSyncAt' },
  { label: '调用次数', value: 'requestCount' },
  { label: '错误率', value: 'errorRate' },
  { label: '失败请求', value: 'failedRequestCount' },
  { label: '失败日志', value: 'failureLogCount' },
  { label: '最近失败时间', value: 'lastFailureAt' },
  { label: '重试记录', value: 'retryLogCount' },
  { label: '最近重试', value: 'lastRetryAt' },
  { label: '最近失败', value: 'lastFailureReason' },
  { label: '说明', value: 'message' }
];

const loading = ref(false);
const testingAll = ref(false);
const testingPlatform = ref('');
const reauthorizingPlatform = ref('');
const platforms = ref<PlatformInterfaceStatus[]>([]);
const platformsLoadError = ref('');
const authorizationDialogVisible = ref(false);
const authorizationLoading = ref(false);
const authorizationSaving = ref(false);
const oauthStarting = ref(false);
const oauthRefreshing = ref(false);
const oauthRefreshingAll = ref(false);
const businessApiCalling = ref(false);
const authorizationPlatform = ref<PlatformInterfaceStatus | null>(null);
const authorizationConfig = ref<PlatformAuthorizationConfig | null>(null);
const lastBusinessApiResult = ref<PlatformBusinessApiResult | null>(null);
const authorizationForm = reactive({
  authMode: getDefaultPlatformAuthMode(),
  apiAuthMode: 'bearer' as PlatformApiAuthMode,
  apiPingMethod: 'GET' as PlatformApiPingMethod,
  apiPingUrl: '',
  businessApiMethod: 'POST' as PlatformBusinessApiMethod,
  businessApiUrl: '',
  businessApiSyncType: 'platform_business_api',
  businessApiOperationsText: '',
  businessApiOperationCode: 'default',
  businessApiPayloadText: '',
  businessApiMetadataText: '',
  businessApiIdempotencyKey: '',
  apiSignatureMode: 'none' as PlatformApiSignatureMode,
  apiSignatureHeader: 'x-signature',
  apiTimestampHeader: 'x-timestamp',
  apiSignaturePayloadTemplate: '',
  apiSignatureDigestEncoding: 'hex' as PlatformApiSignatureDigestEncoding,
  callbackSignatureMode: 'none' as PlatformApiSignatureMode,
  callbackSignatureLocation: 'header' as PlatformCallbackSignatureLocation,
  callbackSignatureName: 'x-oauth-signature',
  callbackTimestampName: 'x-oauth-timestamp',
  shopName: '',
  appKey: '',
  appSecret: '',
  accessToken: '',
  refreshToken: '',
  tokenExpiresAt: '',
  scopesText: '',
  authorizationUrl: '',
  tokenUrl: '',
  redirectUri: '',
  clientIdParam: 'client_id',
  clearSecrets: false
});
const query = reactive({
  keyword: '',
  status: '' as OpsHealthStatus | '',
  authorizationStatus: '' as PlatformAuthorizationStatus | ''
});
const tableDensity = ref<TableDensity>('default');
const visibleColumns = ref<string[]>([]);
const savedViews = ref<UserTableView[]>([]);
const savedViewId = ref('');
const sortConfig = ref<{ prop?: string; order?: 'ascending' | 'descending' | null }>({});
const viewsLoaded = ref(false);
const activePlatformsQueryKey = ref('');

const normalCount = computed(
  () => platforms.value.filter((item) => item.status === 'normal').length
);
const errorCount = computed(
  () =>
    platforms.value.filter(
      (item) => item.status === 'error' || item.status === 'critical' || item.status === 'warning'
    ).length
);
const notConfiguredCount = computed(
  () =>
    platforms.value.filter(
      (item) =>
        item.authorizationStatus === 'not_configured' || item.authorizationStatus === 'expired'
    ).length
);
const canRefreshOAuthToken = computed(
  () =>
    authorizationForm.authMode === 'oauth' &&
    Boolean(authorizationConfig.value?.hasRefreshToken) &&
    Boolean(authorizationConfig.value?.tokenUrl)
);
const businessApiOperationOptions = computed(() => {
  const config = authorizationConfig.value;
  if (!config) return [];
  const options: Array<{ label: string; value: string }> = [];
  if (config.businessApiUrl) {
    options.push({ label: '默认业务 API', value: 'default' });
  }
  for (const operation of config.businessApiOperations) {
    options.push({
      label: operation.name ? `${operation.name}（${operation.code}）` : operation.code,
      value: operation.code
    });
  }
  return options;
});
const businessApiExternalRequestText = computed(() => {
  const result = lastBusinessApiResult.value;
  if (!result) return '-';
  const metadata = result.log.metadata ?? {};
  if (metadata.reason === 'business_api_idempotency_duplicate_success') {
    return '未发送（幂等保护）';
  }
  if (metadata.externalRequestSent === false || result.log.requestCount === 0) {
    return '未发送';
  }
  return '已发送';
});
const businessApiOperationEvidenceItems = computed(
  () => authorizationConfig.value?.businessApiOperationEvidence ?? []
);
const tableSize = computed(() => {
  if (tableDensity.value === 'compact') return 'small';
  if (tableDensity.value === 'loose') return 'large';
  return 'default';
});
const filterChips = computed(() => {
  const chips: Array<{ key: string; label: string; value: string }> = [];
  const authorizationLabel = authorizationStatusOptions.find(
    (option) => option.value === query.authorizationStatus
  )?.label;
  if (authorizationLabel) {
    chips.push({ key: 'authorizationStatus', label: '授权', value: authorizationLabel });
  }
  return chips;
});
const platformRows = computed(() => {
  const keyword = query.keyword.trim().toLowerCase();
  const filtered = platforms.value.filter((item) => {
    const matchesKeyword = keyword
      ? [
          item.platform,
          item.displayName,
          item.message,
          item.lastFailureReason,
          item.failedRequestCount,
          item.failureLogCount,
          item.retryLogCount,
          getHealthLabel(item.status),
          getAuthorizationLabel(item.authorizationStatus)
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(keyword))
      : true;
    const matchesStatus = query.status ? item.status === query.status : true;
    const matchesAuthorization = query.authorizationStatus
      ? item.authorizationStatus === query.authorizationStatus
      : true;
    return matchesKeyword && matchesStatus && matchesAuthorization;
  });

  return sortPlatforms(filtered);
});

onMounted(() => {
  void Promise.all([
    loadTableViews(),
    loadPlatformOptions({ force: false }),
    loadPlatforms({ force: false })
  ]);
});

usePageRefresh(
  async (options) => {
    await Promise.all([
      loadPlatformOptions({
        background: options.background,
        force: options.force ?? true
      }),
      loadPlatforms({
        background: options.background,
        force: options.force ?? true
      })
    ]);
  },
  { label: '平台接口状态' }
);

const stopRealtimeRefresh = onRealtimeQueryInvalidated(
  ['ops-platform-status', 'data-dictionaries'],
  ({ scopes }) => {
    if (scopes.includes('data-dictionaries')) {
      void loadPlatformOptions({
        background: authorizationModeDictionaries.value.length > 0,
        force: true
      });
    }

    if (scopes.includes('ops-platform-status')) {
      void loadPlatforms({
        background: platforms.value.length > 0,
        force: true
      });
    }
  }
);

onBeforeUnmount(stopRealtimeRefresh);

function buildPlatformOptionParams(group: string): DataDictionaryQuery {
  return {
    page: 1,
    pageSize: 50,
    group,
    sortBy: 'sortOrder',
    sortOrder: 'asc'
  };
}

async function loadPlatformOptions(options: { background?: boolean; force?: boolean } = {}) {
  try {
    const data = await dataCenterApi.listDictionaries(
      buildPlatformOptionParams(PLATFORM_AUTH_MODE_DICTIONARY_GROUP)
    );
    authorizationModeDictionaries.value = data.items;
  } catch (error) {
    if (!options.background) {
      ElMessage.error(error instanceof Error ? error.message : '加载平台接口选项失败');
    }
  }
}

async function loadPlatforms(options: { background?: boolean; force?: boolean } = {}) {
  const key = createSmartQueryKey('ops-platform-status');
  const cached = getSmartQueryData<{ items: PlatformInterfaceStatus[] }>(key);

  activePlatformsQueryKey.value = key;

  if (cached) {
    platforms.value = cached.items;
    platformsLoadError.value = '';
  }

  loading.value = !cached && !options.background;

  try {
    const result = await refreshSmartQuery({
      key,
      fetcher: () => opsApi.platforms(),
      force: options.force ?? true
    });

    if (activePlatformsQueryKey.value !== key) {
      return;
    }

    if (result.changed || !cached) {
      platforms.value = result.data.items;
      platformsLoadError.value = '';
    }
  } catch (error) {
    if (!options.background) {
      platformsLoadError.value = getLoadErrorMessage(error, '加载平台接口状态失败');
      ElMessage.error(platformsLoadError.value);
    }
  } finally {
    if (activePlatformsQueryKey.value === key) {
      loading.value = false;
    }
  }
}

function handleSearch() {
  // 固定平台状态列表在客户端筛选，无需重新请求。
}

function handleSortChange(payload: { prop?: string; order?: 'ascending' | 'descending' | null }) {
  sortConfig.value = payload.prop ? { prop: payload.prop, order: payload.order } : {};
}

function clearFilters() {
  query.keyword = '';
  query.status = '';
  query.authorizationStatus = '';
  savedViewId.value = '';
  tableDensity.value = 'default';
  sortConfig.value = {};
}

function goCapabilityMatrix() {
  void router.push('/system/capabilities#current-settings');
}

function removeFilter(key: string) {
  if (key === 'authorizationStatus') query.authorizationStatus = '';
}

async function loadTableViews(applyDefault = true) {
  if (viewsLoaded.value && applyDefault) return;
  try {
    const data = await userTableViewsApi.list({ page: 1, pageSize: 100, tableKey });
    savedViews.value = data.items;
    if (applyDefault) {
      const defaultView = data.items.find((view) => view.isDefault);
      if (defaultView) applyView(defaultView);
      viewsLoaded.value = true;
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载保存视图失败');
  }
}

async function saveTableView() {
  try {
    const { value } = await ElMessageBox.prompt('请输入视图名称', '保存平台接口状态视图', {
      inputValue: '平台接口状态常用视图',
      inputPattern: /^.{1,60}$/,
      inputErrorMessage: '视图名称不能为空，且不超过 60 个字符',
      confirmButtonText: '保存',
      cancelButtonText: '取消'
    });
    const created = await userTableViewsApi.create({
      tableKey,
      viewName: value.trim(),
      filters: {
        keyword: query.keyword,
        status: query.status,
        authorizationStatus: query.authorizationStatus
      },
      sortConfig: sortConfig.value,
      columns: visibleColumns.value.length
        ? visibleColumns.value
        : columnOptions.map((column) => column.value),
      density: tableDensity.value,
      pageSize: 20,
      isDefault: savedViews.value.length === 0
    });
    await loadTableViews(false);
    savedViewId.value = created.id;
    ElMessage.success('表格视图已保存');
  } catch (error) {
    if (error === 'cancel' || error === 'close') return;
    ElMessage.error(error instanceof Error ? error.message : '保存视图失败');
  }
}

function applySavedView(id: string) {
  const view = savedViews.value.find((item) => item.id === id);
  if (!view) return;
  applyView(view);
  ElMessage.success('已应用保存视图');
}

function applyView(view: UserTableView) {
  const filters = view.filters;
  query.keyword = typeof filters.keyword === 'string' ? filters.keyword : '';
  query.status = isHealthStatus(filters.status) ? filters.status : '';
  query.authorizationStatus = isAuthorizationStatus(filters.authorizationStatus)
    ? filters.authorizationStatus
    : '';
  tableDensity.value = 'default';
  visibleColumns.value = normalizeColumns(view.columns);
  sortConfig.value = parseSortConfig(view.sortConfig);
  savedViewId.value = view.id;
}

function isColumnVisible(column: string) {
  return visibleColumns.value.length ? visibleColumns.value.includes(column) : true;
}

function normalizeColumns(columns: string[]) {
  const allowed = new Set(columnOptions.map((option) => option.value));
  return columns.length
    ? columns.filter((column) => allowed.has(column))
    : columnOptions.map((column) => column.value);
}

function parseSortConfig(value: Record<string, unknown>): {
  prop?: string;
  order?: 'ascending' | 'descending' | null;
} {
  const prop = typeof value.prop === 'string' ? value.prop : undefined;
  const order =
    value.order === 'ascending' || value.order === 'descending' || value.order === null
      ? value.order
      : undefined;
  return prop ? { prop, order } : {};
}

function sortPlatforms(items: PlatformInterfaceStatus[]) {
  const prop = sortConfig.value.prop;
  const order = sortConfig.value.order;
  if (!prop || !order) return items;

  const direction = order === 'ascending' ? 1 : -1;
  return [...items].sort((left, right) => {
    const leftValue = getSortableValue(left, prop);
    const rightValue = getSortableValue(right, prop);
    if (leftValue === rightValue) return 0;
    if (leftValue === null) return 1;
    if (rightValue === null) return -1;
    return leftValue > rightValue ? direction : -direction;
  });
}

function getSortableValue(item: PlatformInterfaceStatus, prop: string): string | number | null {
  if (
    prop === 'requestCount' ||
    prop === 'failedRequestCount' ||
    prop === 'failureLogCount' ||
    prop === 'retryLogCount'
  ) {
    return Number(item[prop as keyof PlatformInterfaceStatus]) || 0;
  }
  if (prop === 'errorRate') return Number.parseFloat(item.errorRate) || 0;
  if (
    prop === 'tokenExpiresAt' ||
    prop === 'lastSyncAt' ||
    prop === 'lastFailureAt' ||
    prop === 'lastRetryAt'
  ) {
    const value = item[prop];
    if (!value) return null;
    const timestamp = new Date(value).getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
  }
  const value = item[prop as keyof PlatformInterfaceStatus];
  if (value === undefined || value === null) return null;
  return String(value).toLowerCase();
}

function showExportMessage() {
  if (!platforms.value.length) {
    ElMessage.warning('暂无可导出的平台接口状态');
    return;
  }

  const count = exportRowsToCsv(
    'platform-interface-status',
    [
      { header: '平台', value: (row) => row.displayName },
      { header: '平台编码', value: (row) => row.platform },
      { header: '接口状态', value: (row) => getHealthLabel(row.status) },
      { header: '授权状态', value: (row) => getAuthorizationLabel(row.authorizationStatus) },
      { header: 'Token 到期', value: (row) => formatDate(row.tokenExpiresAt) },
      { header: '最后同步', value: (row) => formatDate(row.lastSyncAt) },
      { header: '请求数', value: (row) => row.requestCount },
      { header: '失败请求数', value: (row) => row.failedRequestCount },
      { header: '错误率', value: (row) => formatErrorRate(row.errorRate) },
      { header: '失败原因', value: (row) => row.lastFailureReason ?? '' },
      { header: '可重新授权', value: (row) => (row.canReauthorize ? '是' : '否') },
      { header: '可检查配置', value: (row) => (row.canTestConnection ? '是' : '否') },
      { header: '说明', value: (row) => row.message }
    ],
    platforms.value
  );

  ElMessage.success(`已导出 ${count} 条平台接口状态`);
}

async function testPlatform(row: PlatformInterfaceStatus) {
  testingPlatform.value = row.platform;
  try {
    const result = await opsApi.testPlatformConnection(row.platform, { syncType: 'test' });
    notifyPlatformConnectionCheckResult(result);
    await loadPlatforms({ force: true });
  } finally {
    testingPlatform.value = '';
  }
}

async function testAllPlatforms() {
  testingAll.value = true;
  try {
    const results: PlatformConnectionCheckResult[] = [];
    let requestFailedCount = 0;
    for (const platform of platforms.value) {
      try {
        results.push(
          await opsApi.testPlatformConnection(platform.platform, { syncType: 'test_all' })
        );
      } catch (error) {
        requestFailedCount += 1;
        ElMessage.error(
          error instanceof Error
            ? `${platform.displayName} 检查失败：${error.message}`
            : `${platform.displayName} 检查失败`
        );
      }
    }
    notifyPlatformConnectionBatchResult(results, requestFailedCount);
    await loadPlatforms({ force: true });
  } finally {
    testingAll.value = false;
  }
}

type PlatformConnectionCheckResult = Awaited<ReturnType<typeof opsApi.testPlatformConnection>>;

function isPlatformCheckExternalRequestSent(log: PlatformSyncLog | null | undefined) {
  return Boolean(log && log.requestCount > 0 && log.metadata?.externalRequestSent === true);
}

function notifyPlatformConnectionCheckResult(result: PlatformConnectionCheckResult) {
  const externalRequestSent = isPlatformCheckExternalRequestSent(result.log);
  if (result.status === 'normal' && externalRequestSent) {
    ElMessage.success(
      `${result.message}；成功只证明本次 Ping/检查接口真实可访问，订单/发货/退款 API 仍需逐操作业务 API 联调`
    );
    return;
  }

  if (result.status === 'normal') {
    ElMessage.info(`${result.message}；未发送外部平台请求，不代表订单/发货/退款 API 已接通`);
    return;
  }

  if (result.status === 'error' || result.status === 'critical') {
    ElMessage.error(result.message);
    return;
  }

  ElMessage.warning(result.message);
}

function notifyPlatformConnectionBatchResult(
  results: PlatformConnectionCheckResult[],
  requestFailedCount: number
) {
  const normalCount = results.filter((item) => item.status === 'normal').length;
  const abnormalCount = results.length - normalCount + requestFailedCount;
  const externalRequestCount = results.filter((item) =>
    isPlatformCheckExternalRequestSent(item.log)
  ).length;

  if (!results.length && requestFailedCount === 0) {
    ElMessage.warning('暂无平台可检查');
    return;
  }

  if (abnormalCount > 0) {
    ElMessage.warning(
      `平台检查完成：正常 ${normalCount}，异常 ${abnormalCount}，真实外部请求 ${externalRequestCount}；异常平台不会算已接通`
    );
    return;
  }

  if (externalRequestCount === 0) {
    ElMessage.info(
      `平台配置检查完成：正常 ${normalCount}，但未发送外部平台请求；不能证明订单/发货/退款 API 已接通`
    );
    return;
  }

  if (externalRequestCount < normalCount) {
    ElMessage.info(
      `平台检查完成：正常 ${normalCount}，真实外部请求 ${externalRequestCount}；部分平台未发送外部请求，不能证明所有平台订单/发货/退款 API 已接通`
    );
    return;
  }

  ElMessage.success(
    `平台 Ping 检查完成：正常 ${normalCount}，真实外部请求 ${externalRequestCount}；成功只证明这些 Ping/检查接口真实可访问，订单/发货/退款 API 仍需逐操作业务 API 联调`
  );
}

async function openAuthorizationConfig(row: PlatformInterfaceStatus) {
  authorizationPlatform.value = row;
  authorizationDialogVisible.value = true;
  authorizationLoading.value = true;
  reauthorizingPlatform.value = row.platform;
  try {
    const config = await opsApi.platformAuthorization(row.platform);
    authorizationConfig.value = config;
    fillAuthorizationForm(config);
  } finally {
    reauthorizingPlatform.value = '';
    authorizationLoading.value = false;
  }
}

function isOAuthStartReady(config: PlatformAuthorizationConfig) {
  return (
    config.authMode === 'oauth' &&
    config.hasAppKey &&
    Boolean(config.authorizationUrl) &&
    Boolean(config.tokenUrl)
  );
}

async function startOAuthFromRow(row: PlatformInterfaceStatus) {
  reauthorizingPlatform.value = row.platform;
  try {
    const config = await opsApi.platformAuthorization(row.platform);
    authorizationPlatform.value = row;
    authorizationConfig.value = config;
    fillAuthorizationForm(config);

    if (!isOAuthStartReady(config)) {
      await openAuthorizationConfig(row);
      ElMessage.warning('请先补齐 OAuth 模式、App Key、授权 URL 和 Token URL，再发起真实授权');
      return;
    }

    const result = await opsApi.startPlatformOAuth(row.platform, {
      authorizationUrl: config.authorizationUrl,
      tokenUrl: config.tokenUrl,
      redirectUri: config.redirectUri,
      scopes: config.scopes,
      clientIdParam: config.clientIdParam || 'client_id'
    });
    window.open(result.authorizationUrl, '_blank', 'noopener,noreferrer');
    ElMessage.info(
      'OAuth 授权链接已生成并打开；这一步未取得 Token，平台回调并成功换取 Token 后才算授权完成'
    );
    await loadPlatforms({ force: true });
  } finally {
    reauthorizingPlatform.value = '';
  }
}

async function saveAuthorization() {
  if (!authorizationPlatform.value) return;
  let businessApiOperations: PlatformBusinessApiOperation[];
  try {
    businessApiOperations = parseBusinessApiOperations(authorizationForm.businessApiOperationsText);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '业务操作模板格式错误');
    return;
  }
  authorizationSaving.value = true;
  try {
    const result = await opsApi.savePlatformAuthorization(authorizationPlatform.value.platform, {
      authMode: authorizationForm.authMode,
      apiAuthMode: authorizationForm.apiAuthMode,
      apiPingMethod: authorizationForm.apiPingMethod,
      apiPingUrl: authorizationForm.apiPingUrl || null,
      businessApiMethod: authorizationForm.businessApiMethod,
      businessApiUrl: authorizationForm.businessApiUrl || null,
      businessApiSyncType: authorizationForm.businessApiSyncType || null,
      businessApiOperations,
      apiSignatureMode: authorizationForm.apiSignatureMode,
      apiSignatureHeader:
        authorizationForm.apiSignatureMode === 'none'
          ? null
          : authorizationForm.apiSignatureHeader || 'x-signature',
      apiTimestampHeader:
        authorizationForm.apiSignatureMode === 'none'
          ? null
          : authorizationForm.apiTimestampHeader || 'x-timestamp',
      apiSignaturePayloadTemplate:
        authorizationForm.apiSignatureMode === 'none'
          ? null
          : authorizationForm.apiSignaturePayloadTemplate || null,
      apiSignatureDigestEncoding: authorizationForm.apiSignatureDigestEncoding,
      callbackSignatureMode: authorizationForm.callbackSignatureMode,
      callbackSignatureLocation: authorizationForm.callbackSignatureLocation,
      callbackSignatureName:
        authorizationForm.callbackSignatureMode === 'none'
          ? null
          : authorizationForm.callbackSignatureName || 'x-oauth-signature',
      callbackTimestampName:
        authorizationForm.callbackSignatureMode === 'none'
          ? null
          : authorizationForm.callbackTimestampName || 'x-oauth-timestamp',
      shopName: authorizationForm.shopName || null,
      appKey: authorizationForm.appKey || undefined,
      appSecret: authorizationForm.appSecret || undefined,
      accessToken: authorizationForm.accessToken || undefined,
      refreshToken: authorizationForm.refreshToken || undefined,
      tokenExpiresAt: authorizationForm.tokenExpiresAt || null,
      scopes: parseScopes(authorizationForm.scopesText),
      authorizationUrl: authorizationForm.authorizationUrl || null,
      tokenUrl: authorizationForm.tokenUrl || null,
      redirectUri: authorizationForm.redirectUri || null,
      clientIdParam: authorizationForm.clientIdParam || 'client_id',
      clearSecrets: authorizationForm.clearSecrets
    });
    authorizationConfig.value = result;
    fillAuthorizationForm(result);
    ElMessage.info(
      result.businessApiUrl
        ? '平台授权参数已保存；业务 API 仍需用真实 URL、测试参数和成功回执完成联调后才算已接通'
        : result.apiPingUrl
          ? '平台授权参数已保存；配置检查会按门禁尝试真实 Ping，示例 URL、缺 Token 或签名错误不会算已接通'
          : '平台授权参数已保存；仅保存授权参数，配置真实 Ping URL 或业务 API URL 后才能执行外部检查'
    );
    authorizationDialogVisible.value = false;
    await loadPlatforms({ force: true });
  } finally {
    authorizationSaving.value = false;
  }
}

async function callBusinessApi() {
  if (!authorizationPlatform.value || businessApiOperationOptions.value.length === 0) return;
  let payload: Record<string, unknown>;
  let metadata: Record<string, unknown>;
  try {
    payload = parseBusinessApiCallObject(authorizationForm.businessApiPayloadText, '联调 Payload');
    metadata = parseBusinessApiCallObject(
      authorizationForm.businessApiMetadataText,
      '联调 Metadata'
    );
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '业务 API 联调参数格式错误');
    return;
  }
  const normalizedMetadata = {
    ...metadata,
    source:
      typeof metadata.source === 'string' && metadata.source.trim()
        ? metadata.source.trim()
        : 'admin_platform_status'
  };
  try {
    await ElMessageBox.confirm(
      '这会用当前填写的 Payload 真实请求已保存的外部平台业务 API，只有平台回执包含标准成功字段或已配置的成功字段才会写成功日志。请确认这些参数来自平台沙箱或测试订单，不会误触发发货或退款。',
      '确认调用业务 API',
      {
        confirmButtonText: '确认调用',
        cancelButtonText: '取消',
        type: 'warning'
      }
    );
  } catch {
    return;
  }
  businessApiCalling.value = true;
  try {
    const result = await opsApi.callPlatformBusinessApi(authorizationPlatform.value.platform, {
      operation: authorizationForm.businessApiOperationCode || 'default',
      syncType:
        authorizationForm.businessApiOperationCode === 'default'
          ? authorizationForm.businessApiSyncType || 'platform_business_api'
          : null,
      idempotencyKey: authorizationForm.businessApiIdempotencyKey || null,
      payload,
      metadata: normalizedMetadata
    });
    lastBusinessApiResult.value = result;
    if (result.status === 'normal') {
      ElMessage.success(
        `${result.message}；只代表当前平台、当前操作模板和本次回执字段通过，不代表该平台所有订单/发货/退款接口都已联调`
      );
    } else {
      ElMessage.warning(result.message);
    }
    await Promise.all([loadPlatforms({ force: true }), refreshAuthorizationConfig()]);
  } finally {
    businessApiCalling.value = false;
  }
}

async function refreshAuthorizationConfig() {
  if (!authorizationPlatform.value) return;
  authorizationConfig.value = await opsApi.platformAuthorization(
    authorizationPlatform.value.platform
  );
}

async function startOAuth() {
  if (!authorizationPlatform.value) return;
  oauthStarting.value = true;
  try {
    const result = await opsApi.startPlatformOAuth(authorizationPlatform.value.platform, {
      authorizationUrl: authorizationForm.authorizationUrl || null,
      tokenUrl: authorizationForm.tokenUrl || null,
      redirectUri: authorizationForm.redirectUri || null,
      scopes: parseScopes(authorizationForm.scopesText),
      clientIdParam: authorizationForm.clientIdParam || 'client_id'
    });
    window.open(result.authorizationUrl, '_blank', 'noopener,noreferrer');
    ElMessage.info(
      'OAuth 授权链接已生成并打开；这一步未取得 Token，平台回调并成功换取 Token 后才算授权完成'
    );
  } finally {
    oauthStarting.value = false;
  }
}

async function refreshOAuthToken() {
  if (!authorizationPlatform.value) return;
  oauthRefreshing.value = true;
  try {
    const result = await opsApi.refreshPlatformOAuthToken(authorizationPlatform.value.platform);
    if (result.status === 'refreshed' && result.authorization) {
      authorizationConfig.value = result.authorization;
      fillAuthorizationForm(result.authorization);
      ElMessage.success('平台 OAuth Token 已真实刷新并保存');
    } else {
      ElMessage.error(result.message || '平台 OAuth Token 刷新失败');
    }
    await loadPlatforms({ force: true });
  } finally {
    oauthRefreshing.value = false;
  }
}

async function refreshExpiringOAuthTokens() {
  oauthRefreshingAll.value = true;
  try {
    const result = await opsApi.refreshExpiringPlatformOAuthTokens();
    if (result.failedCount > 0) {
      ElMessage.warning(
        `临期 Token 刷新完成：成功 ${result.refreshedCount}，失败 ${result.failedCount}`
      );
    } else if (result.refreshedCount > 0) {
      ElMessage.success(`已真实刷新 ${result.refreshedCount} 个临期 Token`);
    } else {
      ElMessage.info('没有需要刷新的临期 Token');
    }
    await loadPlatforms({ force: true });
  } finally {
    oauthRefreshingAll.value = false;
  }
}

function fillAuthorizationForm(config: PlatformAuthorizationConfig) {
  authorizationForm.authMode = config.authMode;
  authorizationForm.apiAuthMode = config.apiAuthMode;
  authorizationForm.apiPingMethod = config.apiPingMethod;
  authorizationForm.apiPingUrl = config.apiPingUrl ?? '';
  authorizationForm.businessApiMethod = config.businessApiMethod;
  authorizationForm.businessApiUrl = config.businessApiUrl ?? '';
  authorizationForm.businessApiSyncType = config.businessApiSyncType ?? 'platform_business_api';
  authorizationForm.businessApiOperationsText = formatBusinessApiOperations(
    config.businessApiOperations
  );
  authorizationForm.businessApiOperationCode = config.businessApiUrl
    ? 'default'
    : (config.businessApiOperations[0]?.code ?? 'default');
  authorizationForm.apiSignatureMode = config.apiSignatureMode;
  authorizationForm.apiSignatureHeader = config.apiSignatureHeader ?? 'x-signature';
  authorizationForm.apiTimestampHeader = config.apiTimestampHeader ?? 'x-timestamp';
  authorizationForm.apiSignaturePayloadTemplate = config.apiSignaturePayloadTemplate ?? '';
  authorizationForm.apiSignatureDigestEncoding = config.apiSignatureDigestEncoding ?? 'hex';
  authorizationForm.callbackSignatureMode = config.callbackSignatureMode;
  authorizationForm.callbackSignatureLocation = config.callbackSignatureLocation;
  authorizationForm.callbackSignatureName = config.callbackSignatureName ?? 'x-oauth-signature';
  authorizationForm.callbackTimestampName = config.callbackTimestampName ?? 'x-oauth-timestamp';
  authorizationForm.shopName = config.shopName ?? '';
  authorizationForm.appKey = '';
  authorizationForm.appSecret = '';
  authorizationForm.accessToken = '';
  authorizationForm.refreshToken = '';
  authorizationForm.tokenExpiresAt = config.tokenExpiresAt ?? '';
  authorizationForm.scopesText = config.scopes.join(',');
  authorizationForm.authorizationUrl = config.authorizationUrl ?? '';
  authorizationForm.tokenUrl = config.tokenUrl ?? '';
  authorizationForm.redirectUri = config.redirectUri ?? '';
  authorizationForm.clientIdParam = config.clientIdParam || 'client_id';
  authorizationForm.clearSecrets = false;
  lastBusinessApiResult.value = null;
  fillBusinessApiCallPayload();
}

function parseScopes(value: string) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function fillBusinessApiPresetTemplates() {
  let existingOperations: PlatformBusinessApiOperation[];
  try {
    existingOperations = parseBusinessApiOperations(authorizationForm.businessApiOperationsText);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '业务操作模板格式错误');
    return;
  }

  const operationByCode = new Map<string, PlatformBusinessApiOperation>();
  for (const operation of existingOperations) {
    operationByCode.set(operation.code, operation);
  }
  for (const operation of businessApiOperationPresets) {
    if (!operationByCode.has(operation.code)) {
      operationByCode.set(operation.code, operation);
    }
  }

  authorizationForm.businessApiOperationsText = formatBusinessApiOperations([
    ...operationByCode.values()
  ]);
  if (
    authorizationForm.businessApiOperationCode === 'default' &&
    !authorizationForm.businessApiUrl
  ) {
    authorizationForm.businessApiOperationCode = businessApiOperationPresets[0]?.code ?? 'default';
  }
  fillBusinessApiCallPayload();
  ElMessage.info('已填入标准业务 API 模板草稿；尚未保存配置，也不代表平台业务 API 已联调');
}

function fillBusinessApiCallPayload() {
  authorizationForm.businessApiPayloadText = JSON.stringify(
    {
      orderId: '',
      buyerId: '',
      skuCode: '',
      deliveryContent: '',
      trackingNo: '',
      refundNo: ''
    },
    null,
    2
  );
  authorizationForm.businessApiMetadataText = JSON.stringify(
    {
      requestId: '',
      source: 'admin_platform_status'
    },
    null,
    2
  );
  authorizationForm.businessApiIdempotencyKey = '';
}

function parseBusinessApiOperations(value: string): PlatformBusinessApiOperation[] {
  if (!value.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('业务操作模板必须是有效 JSON 数组');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('业务操作模板必须是 JSON 数组');
  }
  return parsed.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`业务操作模板第 ${index + 1} 项必须是对象`);
    }
    const data = item as Record<string, unknown>;
    const code = typeof data.code === 'string' ? data.code.trim() : '';
    const method = typeof data.method === 'string' ? data.method.trim().toUpperCase() : 'POST';
    const url = typeof data.url === 'string' ? data.url.trim() : '';
    const syncType = typeof data.syncType === 'string' ? data.syncType.trim() : code;
    const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : null;
    const responseSuccessPath =
      typeof data.responseSuccessPath === 'string' && data.responseSuccessPath.trim()
        ? data.responseSuccessPath.trim()
        : null;
    const responseCodePath =
      typeof data.responseCodePath === 'string' && data.responseCodePath.trim()
        ? data.responseCodePath.trim()
        : null;
    const responseMessagePath =
      typeof data.responseMessagePath === 'string' && data.responseMessagePath.trim()
        ? data.responseMessagePath.trim()
        : null;
    const idempotencyKeyTemplate =
      typeof data.idempotencyKeyTemplate === 'string' && data.idempotencyKeyTemplate.trim()
        ? data.idempotencyKeyTemplate.trim()
        : null;
    if (!code) throw new Error(`业务操作模板第 ${index + 1} 项缺少 code`);
    if (!isBusinessApiMethod(method)) {
      throw new Error(`业务操作模板 ${code} 的 method 不支持`);
    }
    if (!url) throw new Error(`业务操作模板 ${code} 缺少 url`);
    if (!syncType) throw new Error(`业务操作模板 ${code} 缺少 syncType`);
    return {
      code,
      name,
      method,
      url,
      syncType,
      idempotencyKeyTemplate,
      payloadTemplate: data.payloadTemplate ?? null,
      requestHeadersTemplate: parseRequestHeadersTemplate(data.requestHeadersTemplate),
      responseSuccessPath,
      responseSuccessValues: parseStringArray(data.responseSuccessValues),
      responseFailureValues: parseStringArray(data.responseFailureValues),
      responseCodePath,
      responseSuccessCodes: parseStringArray(data.responseSuccessCodes),
      responseFailureCodes: parseStringArray(data.responseFailureCodes),
      responseMessagePath
    };
  });
}

function parseRequestHeadersTemplate(value: unknown) {
  if (value === undefined || value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('requestHeadersTemplate 必须是对象');
  }
  const headers: Record<string, string | number | boolean> = {};
  for (const [key, item] of Object.entries(value)) {
    if (!key.trim()) throw new Error('requestHeadersTemplate 存在空请求头名称');
    if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') {
      throw new Error(`requestHeadersTemplate.${key} 必须是字符串、数字或布尔值`);
    }
    headers[key.trim()] = item;
  }
  return headers;
}

function parseBusinessApiCallObject(value: string, label: string) {
  if (!value.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`${label} 必须是有效 JSON 对象`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} 必须是 JSON 对象`);
  }
  return parsed as Record<string, unknown>;
}

function getBusinessApiResultMetadataText(key: string) {
  const value = lastBusinessApiResult.value?.log.metadata?.[key];
  if (value === undefined || value === null || value === '') return '-';
  if (Array.isArray(value)) return value.join(', ') || '-';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function getBusinessApiEvidenceTitle(item: PlatformBusinessApiOperationEvidence) {
  if (item.operationName) return item.operationName;
  return item.operationSource === 'default' ? '默认业务 API' : item.operationCode;
}

function getBusinessApiEvidenceHttpText(item: PlatformBusinessApiOperationEvidence) {
  if (!item.verified) return '-';
  const httpStatus = item.httpStatus ?? '-';
  const latencyMs =
    item.latencyMs === null || item.latencyMs === undefined ? '-' : `${item.latencyMs}ms`;
  return `${httpStatus} / ${latencyMs}`;
}

function getBusinessApiEvidenceReceiptText(item: PlatformBusinessApiOperationEvidence) {
  if (!item.verified || !item.responseSuccessEvidence) return '-';
  return `${item.responseSuccessEvidence.field}=${item.responseSuccessEvidence.value}`;
}

function getBusinessApiEvidenceLogText(item: PlatformBusinessApiOperationEvidence) {
  if (!item.verified) return '-';
  const logTail = item.logId ? item.logId.slice(-8) : '-';
  return `${item.requestCount} / ${logTail}`;
}

function getBusinessApiEvidenceFingerprintText(item: PlatformBusinessApiOperationEvidence) {
  return item.operationConfigFingerprint?.slice(-8) || '-';
}

function getBusinessApiOperationCodesText(operations: string[] | undefined | null) {
  return operations?.length ? operations.join(' / ') : '已覆盖';
}

function parseStringArray(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

function formatBusinessApiOperations(operations: PlatformBusinessApiOperation[]) {
  return operations.length ? JSON.stringify(operations, null, 2) : '';
}

function isBusinessApiMethod(value: string): value is PlatformBusinessApiMethod {
  return (
    value === 'GET' ||
    value === 'POST' ||
    value === 'PUT' ||
    value === 'PATCH' ||
    value === 'DELETE'
  );
}

function getHealthLabel(status: OpsHealthStatus) {
  return (
    {
      normal: '正常',
      warning: '警告',
      error: '异常',
      critical: '严重',
      unknown: '未知'
    }[status] ?? status
  );
}

function getHealthTone(status: OpsHealthStatus) {
  if (status === 'normal') return 'green';
  if (status === 'warning' || status === 'unknown') return 'orange';
  if (status === 'error' || status === 'critical') return 'red';
  return 'neutral';
}

function getAuthorizationLabel(status: PlatformAuthorizationStatus) {
  return (
    {
      configured: '已保存配置',
      expiring: '即将过期',
      expired: '已过期',
      not_configured: '未配置',
      not_required: '无需授权',
      unknown: '未知'
    }[status] ?? status
  );
}

function getAuthorizationTone(status: PlatformAuthorizationStatus) {
  if (status === 'configured') return 'blue';
  if (status === 'not_required') return 'neutral';
  if (status === 'not_configured' || status === 'expiring') return 'orange';
  if (status === 'expired') return 'red';
  return 'neutral';
}

function getApiSignatureLabel(mode: PlatformApiSignatureMode) {
  return (
    {
      none: '不签名',
      hmac_sha256: 'HMAC-SHA256'
    }[mode] ?? mode
  );
}

function isHealthStatus(value: unknown): value is OpsHealthStatus {
  return (
    value === 'normal' ||
    value === 'warning' ||
    value === 'error' ||
    value === 'critical' ||
    value === 'unknown'
  );
}

function isAuthorizationStatus(value: unknown): value is PlatformAuthorizationStatus {
  return (
    value === 'configured' ||
    value === 'expiring' ||
    value === 'expired' ||
    value === 'not_configured' ||
    value === 'not_required' ||
    value === 'unknown'
  );
}

function formatDate(value?: string | null) {
  return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '-';
}

function formatErrorRate(value?: string | null) {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) return '-';
  return `${(numberValue * 100).toFixed(2)}%`;
}
</script>

<style scoped>
.muted-block {
  margin-top: 4px;
  color: var(--muted-text-color);
  font-size: 12px;
  line-height: 1.4;
}

.auth-alert {
  margin-bottom: 14px;
}

.auth-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  align-items: center;
  margin-bottom: 14px;
  color: var(--muted-text-color);
  font-size: 13px;
}

.full-width {
  width: 100%;
}

.business-template-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
  margin-top: 8px;
  color: var(--muted-text-color);
  font-size: 12px;
  line-height: 1.4;
}

.business-api-evidence-panel {
  padding: 12px;
  margin-bottom: 14px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--muted-bg-color);
}

.business-api-evidence-panel__head {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: baseline;
  margin-bottom: 10px;
}

.business-api-evidence-panel__head span {
  color: var(--muted-text-color);
  font-size: 12px;
}

.business-api-evidence-list {
  display: grid;
  gap: 8px;
}

.business-api-evidence-item {
  display: grid;
  grid-template-columns: auto minmax(120px, 1.4fr) repeat(3, minmax(88px, 1fr));
  gap: 8px 12px;
  align-items: center;
  padding: 8px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  background: var(--surface-color);
}

.business-api-evidence-item div {
  min-width: 0;
}

.business-api-evidence-item span {
  display: block;
  overflow-wrap: anywhere;
  color: var(--muted-text-color);
  font-size: 12px;
}

.business-api-evidence-item strong {
  display: block;
  overflow-wrap: anywhere;
  font-size: 13px;
}

.business-api-result-panel {
  padding: 12px;
  margin-top: 14px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--muted-bg-color);
}

.business-api-result-panel__head {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 10px;
}

.business-api-result-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
}

.business-api-result-grid > div {
  min-width: 0;
}

.business-api-result-grid span {
  display: block;
  margin-bottom: 2px;
  color: var(--muted-text-color);
  font-size: 12px;
}

.business-api-result-grid strong {
  display: block;
  overflow-wrap: anywhere;
  font-size: 13px;
}

.business-api-result-panel p {
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.5;
}

@media (max-width: 720px) {
  .business-api-evidence-item {
    grid-template-columns: 1fr;
  }

  .business-api-result-grid {
    grid-template-columns: 1fr;
  }
}
</style>
