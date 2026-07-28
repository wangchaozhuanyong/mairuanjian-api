<template>
  <section class="v2-exchange-page">
    <section class="v2-page-actionbar" aria-label="汇率操作">
      <div class="v2-exchange-header-actions">
        <AppButton v-if="canCollect" :loading="collecting" @click="collectNow">
          <el-icon><VideoPlay /></el-icon>
          立即采集
        </AppButton>
        <AppButton v-if="canManage" icon-only title="采集设置" @click="openSettings">
          <el-icon><Setting /></el-icon>
        </AppButton>
        <AppButton v-if="canCreate" icon-only title="录入人工汇率" @click="openManualCreate">
          <el-icon><Plus /></el-icon>
        </AppButton>
        <AppButton icon-only title="刷新" :loading="headerLoading" @click="loadAll">
          <el-icon><Refresh /></el-icon>
        </AppButton>
      </div>
    </section>

    <V2AsyncRegion
      variant="section"
      :loading="headerLoading"
      :resolved="Boolean(overview && runtime)"
      :error="headerError"
      loading-title="正在加载汇率状态"
      refreshing-title="正在更新汇率状态"
      error-title="汇率状态加载失败"
      @retry="loadHeader"
    >
      <el-alert
        v-if="!runtime?.settings.emergencyNetworkEnabled"
        type="error"
        title="汇率网络采集已被环境紧急开关关闭"
        description="当前不会请求 Binance 或 OKX，也不会提供加卡自动汇率。"
        show-icon
        :closable="false"
      />
      <el-alert
        v-else-if="overview?.latestRun?.status === 'failed'"
        type="error"
        title="最新一次联网采集失败"
        :description="latestFailureDescription"
        show-icon
        :closable="false"
      />
      <el-alert
        v-else-if="overview?.lastSuccess?.stale"
        type="warning"
        title="上次成功汇率已过期"
        description="过期汇率仅供历史核对，不会自动带入加卡。"
        show-icon
        :closable="false"
      />

      <section class="v2-exchange-overview" aria-label="自动采集汇率概览">
        <div class="v2-exchange-rate-primary" :class="{ 'is-stale': overview?.lastSuccess?.stale }">
          <span>联网采集中间价</span>
          <strong>{{ formatRate(overview?.lastSuccess?.snapshot?.midRateToRmb) }}</strong>
          <small>
            CNY / USDT
            <el-tag
              v-if="overview?.lastSuccess"
              :type="overview.lastSuccess.stale ? 'warning' : 'success'"
              size="small"
              effect="plain"
            >
              {{ overview.lastSuccess.stale ? '已过期' : '有效' }}
            </el-tag>
          </small>
        </div>
        <dl class="v2-exchange-rate-pairs">
          <div>
            <dt>综合买入</dt>
            <dd>
              {{ formatRate(overview?.lastSuccess?.snapshot?.combinedMerchantBuyAverageRateToRmb) }}
            </dd>
          </div>
          <div>
            <dt>综合卖出</dt>
            <dd>
              {{
                formatRate(overview?.lastSuccess?.snapshot?.combinedMerchantSellAverageRateToRmb)
              }}
            </dd>
          </div>
          <div>
            <dt>有效样本</dt>
            <dd>{{ overview?.lastSuccess?.snapshot?.validSampleCount ?? 0 }} 条</dd>
          </div>
          <div>
            <dt>采集时间</dt>
            <dd>{{ formatDate(overview?.lastSuccess?.snapshot?.averagedAt) }}</dd>
          </div>
        </dl>
        <dl class="v2-exchange-runtime">
          <div>
            <dt>自动采集</dt>
            <dd>
              <el-tag
                :type="runtime?.settings.autoEnabled ? 'success' : 'info'"
                size="small"
                effect="plain"
              >
                {{ runtime?.settings.autoEnabled ? '已开启' : '已关闭' }}
              </el-tag>
            </dd>
          </div>
          <div>
            <dt>成交档位</dt>
            <dd>¥{{ formatAmount(runtime?.settings.targetAmountRmb) }}</dd>
          </div>
          <div>
            <dt>采集周期</dt>
            <dd>{{ intervalLabel(runtime?.settings.intervalMinutes) }}</dd>
          </div>
          <div>
            <dt>下次执行</dt>
            <dd>{{ formatDate(runtime?.settings.nextRunAt) }}</dd>
          </div>
          <div>
            <dt>数据保留</dt>
            <dd>最近 {{ runtime?.retention.days ?? 30 }} 天</dd>
          </div>
        </dl>
      </section>
    </V2AsyncRegion>

    <el-tabs v-model="activeTab" class="v2-exchange-tabs">
      <el-tab-pane label="自动采集记录" name="automatic">
        <section class="v2-exchange-toolbar" aria-label="自动采集记录筛选">
          <el-input
            v-model="runQuery.keyword"
            clearable
            placeholder="批次编号、错误代码"
            aria-label="搜索采集记录"
            @keyup.enter="searchRuns"
            @clear="searchRuns"
          />
          <el-select
            v-model="runQuery.status"
            clearable
            placeholder="全部状态"
            aria-label="筛选采集状态"
            @change="searchRuns"
          >
            <el-option label="采集中" value="running" />
            <el-option label="成功" value="success" />
            <el-option label="失败" value="failed" />
          </el-select>
          <el-select
            v-model="runQuery.triggerType"
            clearable
            placeholder="全部触发方式"
            aria-label="筛选触发方式"
            @change="searchRuns"
          >
            <el-option label="定时采集" value="scheduled" />
            <el-option label="立即采集" value="manual" />
            <el-option label="系统采集" value="system" />
          </el-select>
          <el-date-picker
            v-model="runDateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            aria-label="筛选采集日期"
            @change="searchRuns"
          />
          <AppButton icon-only title="搜索" @click="searchRuns">
            <el-icon><Search /></el-icon>
          </AppButton>
        </section>

        <V2AsyncRegion
          :loading="runLoading"
          :resolved="runResolved"
          :error="runError"
          loading-title="正在加载采集记录"
          refreshing-title="正在更新采集记录"
          error-title="采集记录加载失败"
          @retry="loadRuns"
        >
          <section class="v2-exchange-list">
            <el-table
              :aria-busy="runLoading"
              scrollbar-always-on
              show-overflow-tooltip
              class="v2-exchange-table"
              :data="runs"
              row-key="id"
            >
              <template #empty>
                <div class="v2-records-empty">
                  <strong>暂无联网采集记录</strong>
                  <span>到期调度或立即采集后会生成真实批次</span>
                </div>
              </template>
              <el-table-column label="采集时间" width="170" fixed="left">
                <template #default="{ row }">{{ formatDate(row.startedAt) }}</template>
              </el-table-column>
              <el-table-column label="状态" width="92">
                <template #default="{ row }">
                  <el-tag :type="runStatusType(row.status)" size="small" effect="plain">
                    {{ runStatusLabel(row.status) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="触发" width="104">
                <template #default="{ row }">{{ triggerLabel(row.triggerType) }}</template>
              </el-table-column>
              <el-table-column label="成交档位" width="112">
                <template #default="{ row }">¥{{ formatAmount(row.targetAmountRmb) }}</template>
              </el-table-column>
              <el-table-column label="综合买入" min-width="118">
                <template #default="{ row }">
                  {{ formatRate(row.snapshot?.combinedMerchantBuyAverageRateToRmb) }}
                </template>
              </el-table-column>
              <el-table-column label="综合卖出" min-width="118">
                <template #default="{ row }">
                  {{ formatRate(row.snapshot?.combinedMerchantSellAverageRateToRmb) }}
                </template>
              </el-table-column>
              <el-table-column label="中间价" min-width="112">
                <template #default="{ row }">
                  <strong class="v2-exchange-table-rate">
                    {{ formatRate(row.snapshot?.midRateToRmb) }}
                  </strong>
                </template>
              </el-table-column>
              <el-table-column label="有效样本" width="96">
                <template #default="{ row }">{{ row.snapshot?.validSampleCount ?? '-' }}</template>
              </el-table-column>
              <el-table-column label="失败来源" min-width="150" show-overflow-tooltip>
                <template #default="{ row }">
                  {{ row.error ? failureLabel(row) : '-' }}
                </template>
              </el-table-column>
              <el-table-column label="操作" width="76" fixed="right">
                <template #default="{ row }">
                  <AppButton
                    icon-only
                    size="small"
                    variant="ghost"
                    title="查看批次"
                    @click="openRun(row)"
                  >
                    <el-icon><View /></el-icon>
                  </AppButton>
                </template>
              </el-table-column>
            </el-table>

            <div class="v2-exchange-mobile-list">
              <article v-for="run in runs" :key="run.id" class="v2-exchange-mobile-item">
                <header>
                  <div>
                    <el-tag :type="runStatusType(run.status)" size="small" effect="plain">
                      {{ runStatusLabel(run.status) }}
                    </el-tag>
                    <strong>{{ formatRate(run.snapshot?.midRateToRmb) }}</strong>
                  </div>
                  <time>{{ formatDate(run.startedAt) }}</time>
                </header>
                <dl>
                  <div>
                    <dt>触发 / 档位</dt>
                    <dd>
                      {{ triggerLabel(run.triggerType) }} / ¥{{ formatAmount(run.targetAmountRmb) }}
                    </dd>
                  </div>
                  <div>
                    <dt>综合买入 / 卖出</dt>
                    <dd>
                      {{ formatRate(run.snapshot?.combinedMerchantBuyAverageRateToRmb) }} /
                      {{ formatRate(run.snapshot?.combinedMerchantSellAverageRateToRmb) }}
                    </dd>
                  </div>
                  <div v-if="run.error">
                    <dt>失败原因</dt>
                    <dd>{{ failureLabel(run) }}</dd>
                  </div>
                </dl>
                <footer>
                  <span>{{ run.snapshot?.validSampleCount ?? 0 }} 条有效样本</span>
                  <AppButton
                    icon-only
                    size="small"
                    variant="ghost"
                    title="查看批次"
                    @click="openRun(run)"
                  >
                    <el-icon><View /></el-icon>
                  </AppButton>
                </footer>
              </article>
            </div>

            <footer class="v2-records-pagination">
              <span>共 {{ runTotal }} 条</span>
              <el-pagination
                v-model:current-page="runQuery.page"
                v-model:page-size="runQuery.pageSize"
                v-pagination-label
                background
                :page-sizes="[10, 20, 50, 100]"
                layout="sizes, prev, pager, next"
                :total="runTotal"
                @current-change="loadRuns"
                @size-change="resetRunPage"
              />
            </footer>
          </section>
        </V2AsyncRegion>
      </el-tab-pane>

      <el-tab-pane label="人工记录" name="manual">
        <section class="v2-exchange-toolbar v2-exchange-toolbar--manual" aria-label="人工汇率筛选">
          <el-input
            v-model="manualQuery.keyword"
            clearable
            placeholder="备注、操作人"
            @keyup.enter="searchManual"
            @clear="searchManual"
          />
          <el-date-picker
            v-model="manualDateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="记录开始"
            end-placeholder="记录结束"
            @change="searchManual"
          />
          <AppButton icon-only title="搜索" @click="searchManual">
            <el-icon><Search /></el-icon>
          </AppButton>
        </section>

        <V2AsyncRegion
          :loading="manualLoading"
          :resolved="manualResolved"
          :error="manualError"
          loading-title="正在加载人工记录"
          refreshing-title="正在更新人工记录"
          error-title="人工记录加载失败"
          @retry="loadManualEntries"
        >
          <section class="v2-exchange-list">
            <el-table
              :aria-busy="manualLoading"
              scrollbar-always-on
              show-overflow-tooltip
              class="v2-exchange-table"
              :data="manualEntries"
              row-key="id"
            >
              <template #empty>
                <div class="v2-records-empty">
                  <strong>暂无人工汇率记录</strong>
                  <span>人工记录不会覆盖联网汇率</span>
                </div>
              </template>
              <el-table-column label="记录时间" width="170" fixed="left">
                <template #default="{ row }">{{ formatDate(row.recordedAt) }}</template>
              </el-table-column>
              <el-table-column label="Binance 买入" min-width="130">
                <template #default="{ row }">
                  {{ formatRate(row.binanceMerchantBuyRateToRmb) }}
                </template>
              </el-table-column>
              <el-table-column label="Binance 卖出" min-width="130">
                <template #default="{ row }">
                  {{ formatRate(row.binanceMerchantSellRateToRmb) }}
                </template>
              </el-table-column>
              <el-table-column label="OKX 买入" min-width="120">
                <template #default="{ row }">
                  {{ formatRate(row.okxMerchantBuyRateToRmb) }}
                </template>
              </el-table-column>
              <el-table-column label="OKX 卖出" min-width="120">
                <template #default="{ row }">
                  {{ formatRate(row.okxMerchantSellRateToRmb) }}
                </template>
              </el-table-column>
              <el-table-column label="中间价" width="118">
                <template #default="{ row }">
                  <strong class="v2-exchange-table-rate">{{ formatRate(row.midRateToRmb) }}</strong>
                </template>
              </el-table-column>
              <el-table-column label="操作人" width="120">
                <template #default="{ row }">{{ operatorName(row) }}</template>
              </el-table-column>
              <el-table-column prop="remark" label="备注" min-width="180" show-overflow-tooltip />
              <el-table-column label="操作" width="76" fixed="right">
                <template #default="{ row }">
                  <AppButton
                    icon-only
                    size="small"
                    variant="ghost"
                    title="查看人工记录"
                    @click="openManualDetail(row)"
                  >
                    <el-icon><View /></el-icon>
                  </AppButton>
                </template>
              </el-table-column>
            </el-table>

            <div class="v2-exchange-mobile-list">
              <article
                v-for="entry in manualEntries"
                :key="entry.id"
                class="v2-exchange-mobile-item"
              >
                <header>
                  <div>
                    <el-tag type="info" size="small" effect="plain">人工记录</el-tag>
                    <strong>{{ formatRate(entry.midRateToRmb) }}</strong>
                  </div>
                  <time>{{ formatDate(entry.recordedAt) }}</time>
                </header>
                <dl>
                  <div>
                    <dt>Binance 买入 / 卖出</dt>
                    <dd>
                      {{ formatRate(entry.binanceMerchantBuyRateToRmb) }} /
                      {{ formatRate(entry.binanceMerchantSellRateToRmb) }}
                    </dd>
                  </div>
                  <div>
                    <dt>OKX 买入 / 卖出</dt>
                    <dd>
                      {{ formatRate(entry.okxMerchantBuyRateToRmb) }} /
                      {{ formatRate(entry.okxMerchantSellRateToRmb) }}
                    </dd>
                  </div>
                  <div v-if="entry.remark">
                    <dt>备注</dt>
                    <dd>{{ entry.remark }}</dd>
                  </div>
                </dl>
                <footer>
                  <span>{{ operatorName(entry) }}</span>
                  <AppButton
                    icon-only
                    size="small"
                    variant="ghost"
                    title="查看人工记录"
                    @click="openManualDetail(entry)"
                  >
                    <el-icon><View /></el-icon>
                  </AppButton>
                </footer>
              </article>
              <div v-if="!manualEntries.length" class="v2-records-empty">
                <strong>暂无人工汇率记录</strong>
                <span>人工记录不会覆盖联网汇率</span>
              </div>
            </div>

            <footer class="v2-records-pagination">
              <span>共 {{ manualTotal }} 条</span>
              <el-pagination
                v-model:current-page="manualQuery.page"
                v-model:page-size="manualQuery.pageSize"
                v-pagination-label
                background
                :page-sizes="[10, 20, 50, 100]"
                layout="sizes, prev, pager, next"
                :total="manualTotal"
                @current-change="loadManualEntries"
                @size-change="resetManualPage"
              />
            </footer>
          </section>
        </V2AsyncRegion>
      </el-tab-pane>
    </el-tabs>

    <el-drawer v-model="settingsVisible" title="采集设置" size="min(480px, 96vw)">
      <el-form label-position="top" class="v2-exchange-settings">
        <el-form-item label="自动采集">
          <el-switch v-model="settingsForm.autoEnabled" />
        </el-form-item>
        <el-form-item label="采集周期">
          <el-select v-model="settingsForm.intervalMinutes">
            <el-option
              v-for="minutes in runtime?.settings.allowedIntervals ?? defaultIntervals"
              :key="minutes"
              :label="intervalLabel(minutes)"
              :value="minutes"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="目标成交额（人民币）">
          <el-input
            v-model="settingsForm.targetAmountRmb"
            inputmode="decimal"
            maxlength="10"
            placeholder="5000"
          />
        </el-form-item>
        <el-alert
          type="info"
          title="保存后会安排一次立即采集"
          description="设置关闭时仍可由有权限的操作员点击立即采集。"
          show-icon
          :closable="false"
        />
      </el-form>
      <template #footer>
        <div class="v2-exchange-drawer-footer">
          <AppButton variant="ghost" @click="settingsVisible = false">取消</AppButton>
          <AppButton variant="primary" :loading="settingsSaving" @click="saveSettings">
            保存设置
          </AppButton>
        </div>
      </template>
    </el-drawer>

    <el-drawer v-model="runDetailVisible" title="自动采集批次" size="min(880px, 98vw)">
      <V2AsyncRegion
        variant="section"
        :loading="detailLoading"
        :resolved="Boolean(runDetail)"
        :error="detailError"
        loading-title="正在加载采集证据"
        refreshing-title="正在更新采集证据"
        error-title="采集详情加载失败"
        @retry="retryRunDetail"
      >
        <section v-if="runDetail" class="v2-exchange-detail">
          <dl class="v2-exchange-detail-summary">
            <div>
              <dt>批次编号</dt>
              <dd>{{ runDetail.id }}</dd>
            </div>
            <div>
              <dt>状态</dt>
              <dd>{{ runStatusLabel(runDetail.status) }}</dd>
            </div>
            <div>
              <dt>目标成交额</dt>
              <dd>¥{{ formatAmount(runDetail.targetAmountRmb) }}</dd>
            </div>
            <div>
              <dt>开始时间</dt>
              <dd>{{ formatDate(runDetail.startedAt) }}</dd>
            </div>
            <div>
              <dt>综合买入</dt>
              <dd>{{ formatRate(runDetail.snapshot?.combinedMerchantBuyAverageRateToRmb) }}</dd>
            </div>
            <div>
              <dt>综合卖出</dt>
              <dd>{{ formatRate(runDetail.snapshot?.combinedMerchantSellAverageRateToRmb) }}</dd>
            </div>
            <div class="v2-exchange-detail__primary">
              <dt>中间价</dt>
              <dd>{{ formatRate(runDetail.snapshot?.midRateToRmb) }}</dd>
            </div>
            <div v-if="runDetail.error" class="v2-exchange-detail__wide">
              <dt>失败原因</dt>
              <dd>{{ failureLabel(runDetail) }}</dd>
            </div>
            <div v-if="runDetail.error" class="v2-exchange-detail__wide">
              <dt>技术代码</dt>
              <dd>
                <code>{{ runDetail.error.code }}</code>
              </dd>
            </div>
          </dl>
          <section
            v-for="provider in runDetail.providerSnapshots"
            :key="provider.id"
            class="v2-exchange-provider"
          >
            <header>
              <div>
                <strong
                  >{{ providerLabel(provider.provider) }} · {{ sideLabel(provider.side) }}</strong
                >
                <a :href="provider.sourceUrl" target="_blank" rel="noreferrer">官方来源</a>
              </div>
              <span
                >{{ provider.counts.valid }} 条有效 / {{ provider.counts.received }} 条收到</span
              >
            </header>
            <dl>
              <div>
                <dt>平台平均</dt>
                <dd>{{ formatRate(provider.averageRateToRmb) }}</dd>
              </div>
              <div>
                <dt>中位价</dt>
                <dd>{{ formatRate(provider.medianRateToRmb) }}</dd>
              </div>
              <div>
                <dt>最低 / 最高</dt>
                <dd>
                  {{ formatRate(provider.lowestValidRateToRmb) }} /
                  {{ formatRate(provider.highestValidRateToRmb) }}
                </dd>
              </div>
            </dl>
            <div class="v2-exchange-samples">
              <el-table
                scrollbar-always-on
                show-overflow-tooltip
                :data="provider.validSamples"
                size="small"
                row-key="sourceAdId"
              >
                <el-table-column prop="sourceAdId" label="公开广告编号" min-width="180" />
                <el-table-column label="价格" width="92">
                  <template #default="{ row }">{{ formatRate(row.priceToRmb) }}</template>
                </el-table-column>
                <el-table-column label="最低成交额" min-width="120">
                  <template #default="{ row }">¥{{ formatAmount(row.minAmountRmb) }}</template>
                </el-table-column>
                <el-table-column label="最高成交额" min-width="120">
                  <template #default="{ row }">¥{{ formatAmount(row.maxAmountRmb) }}</template>
                </el-table-column>
                <el-table-column prop="completedOrderCount" label="完成订单" width="96" />
                <el-table-column label="完成率" width="88">
                  <template #default="{ row }">{{ formatPercent(row.completionRate) }}</template>
                </el-table-column>
              </el-table>
            </div>
          </section>
        </section>
      </V2AsyncRegion>
    </el-drawer>

    <el-drawer v-model="manualCreateVisible" title="录入人工汇率" size="min(560px, 96vw)">
      <el-form label-position="top" class="v2-exchange-form">
        <section class="v2-exchange-form__group">
          <h2>Binance</h2>
          <div class="v2-exchange-form__grid">
            <el-form-item label="商家买入价"
              ><el-input v-model="manualForm.binanceMerchantBuyRateToRmb" inputmode="decimal"
            /></el-form-item>
            <el-form-item label="商家卖出价"
              ><el-input v-model="manualForm.binanceMerchantSellRateToRmb" inputmode="decimal"
            /></el-form-item>
          </div>
        </section>
        <section class="v2-exchange-form__group">
          <h2>OKX</h2>
          <div class="v2-exchange-form__grid">
            <el-form-item label="商家买入价"
              ><el-input v-model="manualForm.okxMerchantBuyRateToRmb" inputmode="decimal"
            /></el-form-item>
            <el-form-item label="商家卖出价"
              ><el-input v-model="manualForm.okxMerchantSellRateToRmb" inputmode="decimal"
            /></el-form-item>
          </div>
        </section>
        <el-form-item label="记录时间">
          <el-date-picker v-model="manualForm.recordedAt" type="datetime" style="width: 100%" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input
            v-model="manualForm.remark"
            type="textarea"
            :rows="3"
            maxlength="2000"
            show-word-limit
          />
        </el-form-item>
        <el-alert
          type="warning"
          title="人工记录只进入人工历史，不会覆盖自动采集汇率"
          :description="`中间价预览：${manualPreview}`"
          show-icon
          :closable="false"
        />
      </el-form>
      <template #footer>
        <div class="v2-exchange-drawer-footer">
          <AppButton variant="ghost" @click="manualCreateVisible = false">取消</AppButton>
          <AppButton variant="primary" :loading="manualCreating" @click="createManualEntry"
            >确认录入</AppButton
          >
        </div>
      </template>
    </el-drawer>

    <el-drawer v-model="manualDetailVisible" title="人工汇率详情" size="min(560px, 96vw)">
      <section v-if="manualDetail" class="v2-exchange-detail">
        <dl class="v2-exchange-detail-summary">
          <div>
            <dt>记录时间</dt>
            <dd>{{ formatDate(manualDetail.recordedAt) }}</dd>
          </div>
          <div>
            <dt>操作人</dt>
            <dd>{{ operatorName(manualDetail) }}</dd>
          </div>
          <div>
            <dt>Binance 买入 / 卖出</dt>
            <dd>
              {{ formatRate(manualDetail.binanceMerchantBuyRateToRmb) }} /
              {{ formatRate(manualDetail.binanceMerchantSellRateToRmb) }}
            </dd>
          </div>
          <div>
            <dt>OKX 买入 / 卖出</dt>
            <dd>
              {{ formatRate(manualDetail.okxMerchantBuyRateToRmb) }} /
              {{ formatRate(manualDetail.okxMerchantSellRateToRmb) }}
            </dd>
          </div>
          <div class="v2-exchange-detail__primary">
            <dt>中间价</dt>
            <dd>{{ formatRate(manualDetail.midRateToRmb) }}</dd>
          </div>
          <div class="v2-exchange-detail__wide">
            <dt>备注</dt>
            <dd>{{ manualDetail.remark || '-' }}</dd>
          </div>
        </dl>
      </section>
    </el-drawer>
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onDeactivated, reactive, ref, watch } from 'vue';
import { Plus, Refresh, Search, Setting, VideoPlay, View } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import { getApiErrorMessage } from '@/api/client';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { idBusinessV2ExchangeRatesApi } from '@/v2/api/exchangeRates';
import { useV2ModuleRefresh } from '@/v2/composables/useV2Query';
import V2AsyncRegion from '@/v2/components/V2AsyncRegion.vue';
import type {
  V2ExchangeRateEntry,
  V2ExchangeRateOverview,
  V2ExchangeRateRun,
  V2ExchangeRateRunDetail,
  V2ExchangeRateRuntime
} from '@/v2/types/exchangeRates';
import '@/v2/styles/records.css';
import '@/v2/styles/exchange-rates.css';

const RATE_PATTERN = /^\d{1,10}(?:\.\d{1,8})?$/;
const defaultIntervals = [5, 15, 30, 60, 180, 360, 720, 1440];
const failureReasonByCode: Record<string, string> = {
  binance_otc_http_error: '平台接口返回异常',
  binance_otc_timeout: '请求超时',
  binance_otc_network_error: '网络连接失败',
  binance_otc_invalid_response: '返回数据格式异常',
  binance_otc_provider_error: '平台拒绝了采集请求',
  binance_otc_empty_side: '未返回有效报价',
  binance_otc_invalid_target: '成交额参数无效',
  okx_otc_http_error: '平台接口返回异常',
  okx_otc_timeout: '请求超时',
  okx_otc_network_error: '网络连接失败',
  okx_otc_invalid_response: '返回数据格式异常',
  okx_otc_provider_error: '平台拒绝了采集请求',
  okx_otc_empty_side: '未返回有效报价',
  okx_otc_invalid_target: '成交额参数无效',
  otc_average_provider_collection_failed: '至少一个平台采集失败',
  otc_average_invalid_collection: '采集结果无效',
  otc_average_insufficient_valid_quotes: '有效报价数量不足',
  exchange_rate_stale_run_recovered: '超时采集任务已自动终止',
  exchange_rate_unexpected_failure: '采集过程发生未知错误'
};
const authStore = useAuthStore();
const activeTab = ref<'automatic' | 'manual'>('automatic');
const overview = ref<V2ExchangeRateOverview | null>(null);
const runtime = ref<V2ExchangeRateRuntime | null>(null);
const headerLoading = ref(false);
const headerError = ref('');
const collecting = ref(false);
const runs = ref<V2ExchangeRateRun[]>([]);
const runTotal = ref(0);
const runLoading = ref(false);
const runError = ref('');
const runResolved = ref(false);
const runDateRange = ref<[string, string] | []>([]);
const manualEntries = ref<V2ExchangeRateEntry[]>([]);
const manualTotal = ref(0);
const manualLoading = ref(false);
const manualError = ref('');
const manualResolved = ref(false);
const manualDateRange = ref<[string, string] | []>([]);
const settingsVisible = ref(false);
const settingsSaving = ref(false);
const runDetailVisible = ref(false);
const detailLoading = ref(false);
const detailError = ref('');
const runDetail = ref<V2ExchangeRateRunDetail | null>(null);
const runDetailTarget = ref<V2ExchangeRateRun | null>(null);
const manualCreateVisible = ref(false);
const manualCreating = ref(false);
const manualDetailVisible = ref(false);
const manualDetail = ref<V2ExchangeRateEntry | null>(null);
let pollingTimer: number | null = null;

const canCollect = computed(() => hasUserPermission(authStore.user, 'apple.exchange_rate.collect'));
const canManage = computed(() => hasUserPermission(authStore.user, 'apple.exchange_rate.manage'));
const canCreate = computed(() => hasUserPermission(authStore.user, 'apple.exchange_rate.create'));
const runQuery = reactive({
  page: 1,
  pageSize: 20,
  keyword: '',
  status: '' as '' | 'running' | 'success' | 'failed',
  triggerType: '' as '' | 'manual' | 'scheduled' | 'system'
});
const manualQuery = reactive({ page: 1, pageSize: 20, keyword: '' });
const settingsForm = reactive({ autoEnabled: true, intervalMinutes: 15, targetAmountRmb: '5000' });
const manualForm = reactive({
  binanceMerchantBuyRateToRmb: '',
  binanceMerchantSellRateToRmb: '',
  okxMerchantBuyRateToRmb: '',
  okxMerchantSellRateToRmb: '',
  recordedAt: new Date(),
  remark: ''
});

const latestFailureDescription = computed(() => {
  const run = overview.value?.latestRun;
  if (!run?.error) return '';
  return `${providerLabel(run.error.provider)} ${sideLabel(run.error.side)}：${failureReason(
    run.error
  )}。上次成功值已标记过期，不会自动带入加卡。`;
});
const manualPreview = computed(() => {
  const values = [
    manualForm.binanceMerchantBuyRateToRmb,
    manualForm.binanceMerchantSellRateToRmb,
    manualForm.okxMerchantBuyRateToRmb,
    manualForm.okxMerchantSellRateToRmb
  ].map(parseRate);
  if (values.some((value) => value === null)) return '-';
  const [binanceBuy, binanceSell, okxBuy, okxSell] = values as number[];
  return (((binanceBuy + okxBuy) / 2 + (binanceSell + okxSell) / 2) / 2).toFixed(8);
});

async function loadHeader() {
  headerLoading.value = true;
  try {
    [overview.value, runtime.value] = await Promise.all([
      idBusinessV2ExchangeRatesApi.overview(),
      idBusinessV2ExchangeRatesApi.runtime()
    ]);
    headerError.value = '';
  } catch (error) {
    headerError.value = getApiErrorMessage(error);
  } finally {
    headerLoading.value = false;
  }
}

async function loadRuns() {
  runLoading.value = true;
  runError.value = '';
  try {
    const result = await idBusinessV2ExchangeRatesApi.listRuns({
      ...runQuery,
      keyword: runQuery.keyword.trim() || undefined,
      status: runQuery.status || undefined,
      triggerType: runQuery.triggerType || undefined,
      collectedFrom: runDateRange.value[0] || undefined,
      collectedTo: runDateRange.value[1] || undefined
    });
    runs.value = result.items;
    runTotal.value = result.total;
    runResolved.value = true;
  } catch (error) {
    runError.value = getApiErrorMessage(error);
  } finally {
    runLoading.value = false;
  }
}

async function loadManualEntries() {
  manualLoading.value = true;
  manualError.value = '';
  try {
    const result = await idBusinessV2ExchangeRatesApi.listManualEntries({
      ...manualQuery,
      keyword: manualQuery.keyword.trim() || undefined,
      recordedFrom: manualDateRange.value[0] || undefined,
      recordedTo: manualDateRange.value[1] || undefined,
      sortBy: 'recordedAt',
      sortOrder: 'desc'
    });
    manualEntries.value = result.items;
    manualTotal.value = result.total;
    manualResolved.value = true;
  } catch (error) {
    manualError.value = getApiErrorMessage(error);
  } finally {
    manualLoading.value = false;
  }
}

async function loadAll() {
  headerLoading.value = true;
  runLoading.value = true;
  manualLoading.value = true;
  headerError.value = '';
  runError.value = '';
  manualError.value = '';
  try {
    const result = await idBusinessV2ExchangeRatesApi.bootstrap({
      runPage: runQuery.page,
      runPageSize: runQuery.pageSize,
      runKeyword: runQuery.keyword.trim() || undefined,
      runStatus: runQuery.status || undefined,
      runTriggerType: runQuery.triggerType || undefined,
      runCollectedFrom: runDateRange.value[0] || undefined,
      runCollectedTo: runDateRange.value[1] || undefined,
      manualPage: manualQuery.page,
      manualPageSize: manualQuery.pageSize,
      manualKeyword: manualQuery.keyword.trim() || undefined,
      manualRecordedFrom: manualDateRange.value[0] || undefined,
      manualRecordedTo: manualDateRange.value[1] || undefined
    });
    overview.value = result.overview;
    runtime.value = result.runtime;
    runs.value = result.runs.items;
    runTotal.value = result.runs.total;
    runResolved.value = true;
    manualEntries.value = result.manualEntries.items;
    manualTotal.value = result.manualEntries.total;
    manualResolved.value = true;
  } catch (error) {
    const message = getApiErrorMessage(error);
    headerError.value = message;
    runError.value = message;
    manualError.value = message;
    throw error;
  } finally {
    headerLoading.value = false;
    runLoading.value = false;
    manualLoading.value = false;
  }
}

function searchRuns() {
  runQuery.page = 1;
  void loadRuns();
}
function resetRunPage() {
  runQuery.page = 1;
  void loadRuns();
}
function searchManual() {
  manualQuery.page = 1;
  void loadManualEntries();
}
function resetManualPage() {
  manualQuery.page = 1;
  void loadManualEntries();
}

async function collectNow() {
  collecting.value = true;
  try {
    const result = await idBusinessV2ExchangeRatesApi.collect();
    ElMessage.success(`双平台采集成功，中间价 ${formatRate(result.midRateToRmb)}`);
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    collecting.value = false;
    await Promise.all([loadHeader(), loadRuns()]);
  }
}

function openSettings() {
  const current = runtime.value?.settings;
  if (current) {
    Object.assign(settingsForm, {
      autoEnabled: current.autoEnabled,
      intervalMinutes: current.intervalMinutes,
      targetAmountRmb: current.targetAmountRmb
    });
  }
  settingsVisible.value = true;
}

async function saveSettings() {
  const amount = Number(settingsForm.targetAmountRmb);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    ElMessage.warning('目标成交额必须大于 0 且不超过 1,000,000 元');
    return;
  }
  settingsSaving.value = true;
  try {
    await idBusinessV2ExchangeRatesApi.updateSettings({
      autoEnabled: settingsForm.autoEnabled,
      intervalMinutes: settingsForm.intervalMinutes,
      targetAmountRmb: settingsForm.targetAmountRmb.trim()
    });
    settingsVisible.value = false;
    ElMessage.success(settingsForm.autoEnabled ? '设置已保存，已安排立即采集' : '自动采集已关闭');
    await loadHeader();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    settingsSaving.value = false;
  }
}

async function openRun(run: V2ExchangeRateRun) {
  runDetailTarget.value = run;
  runDetailVisible.value = true;
  detailLoading.value = true;
  detailError.value = '';
  runDetail.value = null;
  try {
    runDetail.value = await idBusinessV2ExchangeRatesApi.getRun(run.id);
  } catch (error) {
    detailError.value = getApiErrorMessage(error);
  } finally {
    detailLoading.value = false;
  }
}

function retryRunDetail() {
  if (runDetailTarget.value) void openRun(runDetailTarget.value);
}

function openManualCreate() {
  Object.assign(manualForm, {
    binanceMerchantBuyRateToRmb: '',
    binanceMerchantSellRateToRmb: '',
    okxMerchantBuyRateToRmb: '',
    okxMerchantSellRateToRmb: '',
    recordedAt: new Date(),
    remark: ''
  });
  manualCreateVisible.value = true;
}

async function createManualEntry() {
  const values = [
    manualForm.binanceMerchantBuyRateToRmb,
    manualForm.binanceMerchantSellRateToRmb,
    manualForm.okxMerchantBuyRateToRmb,
    manualForm.okxMerchantSellRateToRmb
  ];
  if (values.some((value) => parseRate(value) === null)) {
    ElMessage.warning('四项汇率都必须是大于 0、最多 8 位小数的数字');
    return;
  }
  manualCreating.value = true;
  try {
    await idBusinessV2ExchangeRatesApi.createManualEntry({
      binanceMerchantBuyRateToRmb: manualForm.binanceMerchantBuyRateToRmb.trim(),
      binanceMerchantSellRateToRmb: manualForm.binanceMerchantSellRateToRmb.trim(),
      okxMerchantBuyRateToRmb: manualForm.okxMerchantBuyRateToRmb.trim(),
      okxMerchantSellRateToRmb: manualForm.okxMerchantSellRateToRmb.trim(),
      recordedAt: manualForm.recordedAt.toISOString(),
      remark: manualForm.remark.trim() || null
    });
    manualCreateVisible.value = false;
    activeTab.value = 'manual';
    ElMessage.success('人工汇率已保存，不会覆盖自动采集值');
    await loadManualEntries();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    manualCreating.value = false;
  }
}

function openManualDetail(entry: V2ExchangeRateEntry) {
  manualDetail.value = entry;
  manualDetailVisible.value = true;
}

function parseRate(value: string) {
  if (!RATE_PATTERN.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}
function formatRate(value: string | null | undefined) {
  if (!value) return '-';
  const [integer, fraction = ''] = value.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  return trimmed ? `${integer}.${trimmed}` : integer;
}
function formatAmount(value: string | null | undefined) {
  if (!value) return '-';
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(Number(value));
}
function formatDate(value: string | null | undefined) {
  if (!value) return '-';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(new Date(value));
}
function formatPercent(value: string | null | undefined) {
  if (!value) return '-';
  return `${(Number(value) * 100).toFixed(1)}%`;
}
function intervalLabel(minutes: number | undefined) {
  if (!minutes) return '-';
  if (minutes < 60) return `${minutes} 分钟`;
  if (minutes % 1440 === 0) return `${minutes / 1440} 天`;
  return `${minutes / 60} 小时`;
}
function runStatusLabel(status: V2ExchangeRateRun['status']) {
  return { running: '采集中', success: '成功', failed: '失败' }[status];
}
function runStatusType(status: V2ExchangeRateRun['status']) {
  return status === 'success' ? 'success' : status === 'failed' ? 'danger' : 'warning';
}
function triggerLabel(trigger: V2ExchangeRateRun['triggerType']) {
  return { scheduled: '定时采集', manual: '立即采集', system: '系统采集' }[trigger];
}
function providerLabel(provider: string | null | undefined) {
  if (provider === 'binance') return 'Binance';
  if (provider === 'okx') return 'OKX';
  if (provider === 'multiple') return 'Binance、OKX';
  if (provider === 'system') return '系统';
  return '-';
}
function sideLabel(side: string | null | undefined) {
  if (side === 'merchant_buy') return '商家买入';
  if (side === 'merchant_sell') return '商家卖出';
  return '';
}
function failureLabel(run: Pick<V2ExchangeRateRun, 'error'>) {
  if (!run.error) return '-';
  return `${providerLabel(run.error.provider)} ${sideLabel(run.error.side)} ${failureReason(
    run.error
  )}`.trim();
}
function failureReason(error: NonNullable<V2ExchangeRateRun['error']>) {
  return failureReasonByCode[error.code] || error.message || '采集失败，请查看批次详情';
}
function operatorName(entry: V2ExchangeRateEntry) {
  return entry.createdBy?.displayName || entry.createdBy?.username || '-';
}

watch(activeTab, (tab) => {
  if (tab === 'manual' && !manualEntries.value.length) void loadManualEntries();
});
function startPolling() {
  stopPolling();
  pollingTimer = window.setInterval(() => {
    void loadHeader();
    if (activeTab.value === 'automatic') void loadRuns();
  }, 30_000);
}

function stopPolling() {
  if (pollingTimer === null) return;
  window.clearInterval(pollingTimer);
  pollingTimer = null;
}

useV2ModuleRefresh({
  moduleKey: 'exchange-rates',
  scope: 'exchange-rates',
  load: loadAll
});
onActivated(startPolling);
onDeactivated(stopPolling);
</script>
