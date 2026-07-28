<template>
  <section class="v2-records-page v2-topup-workbench">
    <V2WorkbenchTabs />

    <header class="v2-module-header">
      <div>
        <p>工作台 / 工作台-加卡</p>
        <h1>加卡</h1>
      </div>
      <div class="v2-records-header-status">
        <el-tag type="success" effect="plain">真实余额</el-tag>
        <el-tag type="info" effect="plain">人工确认入账</el-tag>
        <span>{{ total }} 个 ID</span>
      </div>
    </header>

    <section class="v2-topup-toolbar" aria-label="加卡工作台筛选">
      <label class="v2-topup-filter">
        <span>国家</span>
        <el-select
          v-model="query.countryOptionId"
          clearable
          placeholder="全部国家"
          aria-label="筛选国家"
          @change="handleFilterChange"
        >
          <el-option
            v-for="option in countryOptions"
            :key="option.id"
            :label="option.name"
            :value="option.id"
          />
        </el-select>
      </label>

      <label class="v2-topup-filter">
        <span>余额范围</span>
        <el-select
          v-model="query.balancePreset"
          clearable
          placeholder="全部余额"
          aria-label="筛选余额范围"
          @change="handleBalancePresetChange"
        >
          <el-option label="余额等于 0" value="zero" />
          <el-option label="大于 0 且小于 20" value="positive_under_20" />
          <el-option label="自定义" value="custom" />
        </el-select>
      </label>

      <div v-if="query.balancePreset === 'custom'" class="v2-topup-filter v2-topup-range">
        <span>自定义余额</span>
        <div>
          <el-input
            v-model="query.balanceMin"
            inputmode="decimal"
            maxlength="19"
            placeholder="最低"
            aria-label="最低余额"
          />
          <span>至</span>
          <el-input
            v-model="query.balanceMax"
            inputmode="decimal"
            maxlength="19"
            placeholder="最高"
            aria-label="最高余额"
          />
        </div>
      </div>

      <label class="v2-topup-normal-filter">
        <span>只显示正常 ID</span>
        <el-switch
          v-model="query.onlyNormal"
          aria-label="只显示正常ID"
          @change="handleFilterChange"
        />
      </label>

      <div class="v2-records-toolbar__actions">
        <AppButton icon-only title="应用筛选" @click="handleSearch">
          <el-icon><Search /></el-icon>
        </AppButton>
        <AppButton icon-only title="重置筛选" @click="resetFilters">
          <el-icon><RefreshLeft /></el-icon>
        </AppButton>
        <AppButton icon-only title="刷新数据" :loading="loading" @click="loadWorkbench">
          <el-icon><Refresh /></el-icon>
        </AppButton>
      </div>
    </section>

    <el-alert
      v-if="listError && hasLoadedOnce"
      type="error"
      :title="listError"
      show-icon
      :closable="false"
    />

    <V2PageState
      v-if="isInitialLoading && !items.length"
      state="loading"
      title="正在加载加卡工作台"
    />
    <V2PageState
      v-else-if="listError && !items.length && !hasLoadedOnce"
      state="error"
      title="加卡工作台加载失败"
      :message="listError"
    >
      <AppButton variant="primary" @click="loadWorkbench">重新加载</AppButton>
    </V2PageState>

    <section v-else class="v2-records-list">
      <el-table
        :aria-busy="loading"
        class="v2-records-table v2-topup-table"
        :data="items"
        row-key="id"
        @sort-change="handleSortChange"
      >
        <template #empty>
          <div class="v2-records-empty">
            <strong>暂无 ID</strong>
            <span>当前筛选条件下没有启用的 ID</span>
            <AppButton variant="ghost" @click="resetFilters">重置筛选</AppButton>
          </div>
        </template>

        <el-table-column prop="sortOrder" label="排序" width="76" fixed="left" sortable="custom" />
        <el-table-column
          prop="appleId"
          label="ID 账号"
          min-width="205"
          fixed="left"
          sortable="custom"
        >
          <template #default="{ row }">
            <strong class="v2-topup-account">{{ row.appleIdMasked }}</strong>
          </template>
        </el-table-column>
        <el-table-column label="ID 国家" min-width="100">
          <template #default="{ row }">{{ row.country.name }}</template>
        </el-table-column>
        <el-table-column prop="currentBalance" label="ID 余额" min-width="115" sortable="custom">
          <template #default="{ row }">
            <strong>{{ formatDecimal(row.currentBalance) }}</strong>
          </template>
        </el-table-column>
        <el-table-column
          prop="balanceCostAmount"
          label="人民币成本"
          min-width="130"
          sortable="custom"
        >
          <template #default="{ row }">¥{{ formatDecimal(row.balanceCostAmount) }}</template>
        </el-table-column>
        <el-table-column label="平均成本" min-width="120">
          <template #default="{ row }">¥{{ formatDecimal(row.averageCost, 8) }}</template>
        </el-table-column>
        <el-table-column label="加卡记录" min-width="105">
          <template #default="{ row }">
            <div class="v2-topup-record-links">
              <AppButton
                size="small"
                variant="ghost"
                title="查看该 ID 的完整加卡记录"
                @click="openAccountRecords(row, 'giftCards')"
              >
                <el-icon><Tickets /></el-icon>
                {{ row.topupRecordCount }} 笔
              </AppButton>
              <AppButton
                v-if="canAdjustBalance && row.topupRecordCount > 0"
                icon-only
                size="small"
                variant="ghost"
                title="处理可标记被赎回或撤回的礼品卡"
                @click="openReversalDrawer(row)"
              >
                <el-icon><RefreshLeft /></el-icon>
              </AppButton>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="余额变动" min-width="105">
          <template #default="{ row }">
            <AppButton
              size="small"
              variant="ghost"
              title="查看该 ID 的完整余额变动"
              @click="openAccountRecords(row, 'ledger')"
            >
              <el-icon><DataAnalysis /></el-icon>
              {{ row.balanceChangeCount }} 笔
            </AppButton>
          </template>
        </el-table-column>
        <el-table-column label="最近加卡" min-width="125">
          <template #default="{ row }">
            <span :title="row.lastTopupAt ? formatDate(row.lastTopupAt) : undefined">
              {{ formatElapsed(row.lastTopupAt) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="updatedAt" label="更新时间" min-width="165" sortable="custom">
          <template #default="{ row }">{{ formatDate(row.updatedAt) }}</template>
        </el-table-column>
        <el-table-column label="历史开通业务" min-width="170">
          <template #default="{ row }">
            <div v-if="row.historicalServices.length" class="v2-topup-service-tags">
              <el-tag
                v-for="service in row.historicalServices"
                :key="service.id"
                type="info"
                effect="plain"
                :title="servicePath(service)"
              >
                {{ service.name }}
              </el-tag>
            </div>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="当前开通业务" min-width="170">
          <template #default="{ row }">
            <div v-if="row.currentServices.length" class="v2-topup-service-tags">
              <el-tag
                v-for="service in row.currentServices"
                :key="service.id"
                type="success"
                effect="plain"
                :title="servicePath(service)"
              >
                {{ service.name }}
              </el-tag>
            </div>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="ID 状态" min-width="105">
          <template #default="{ row }">
            <el-tag :type="row.status.code === 'normal' ? 'success' : 'warning'" effect="plain">
              {{ row.status.name }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="98" fixed="right">
          <template #default="{ row }">
            <AppButton
              v-if="canTopup"
              size="small"
              variant="primary"
              title="礼品卡入账"
              @click="openCreditDrawer(row)"
            >
              <el-icon><Plus /></el-icon>
              加卡
            </AppButton>
            <span v-else>-</span>
          </template>
        </el-table-column>
      </el-table>

      <div class="v2-records-mobile-list">
        <article v-for="item in items" :key="item.id" class="v2-records-mobile-item">
          <header>
            <div>
              <strong>{{ item.appleIdMasked }}</strong>
              <span>{{ item.country.name }} / 排序 {{ item.sortOrder }}</span>
            </div>
            <el-tag :type="item.status.code === 'normal' ? 'success' : 'warning'" effect="plain">
              {{ item.status.name }}
            </el-tag>
          </header>
          <dl>
            <div>
              <dt>ID 余额</dt>
              <dd>{{ formatDecimal(item.currentBalance) }}</dd>
            </div>
            <div>
              <dt>人民币成本</dt>
              <dd>¥{{ formatDecimal(item.balanceCostAmount) }}</dd>
            </div>
            <div>
              <dt>平均成本</dt>
              <dd>¥{{ formatDecimal(item.averageCost, 8) }}</dd>
            </div>
            <div>
              <dt>最近加卡</dt>
              <dd>{{ formatElapsed(item.lastTopupAt) }}</dd>
            </div>
            <div>
              <dt>加卡记录</dt>
              <dd>
                <AppButton
                  size="small"
                  variant="ghost"
                  title="查看该 ID 的完整加卡记录"
                  @click="openAccountRecords(item, 'giftCards')"
                >
                  <el-icon><Tickets /></el-icon>
                  {{ item.topupRecordCount }} 笔
                </AppButton>
              </dd>
            </div>
            <div>
              <dt>余额变动</dt>
              <dd>
                <AppButton
                  size="small"
                  variant="ghost"
                  title="查看该 ID 的完整余额变动"
                  @click="openAccountRecords(item, 'ledger')"
                >
                  <el-icon><DataAnalysis /></el-icon>
                  {{ item.balanceChangeCount }} 笔
                </AppButton>
              </dd>
            </div>
            <div class="v2-topup-mobile-service">
              <dt>历史开通业务</dt>
              <dd>
                <div v-if="item.historicalServices.length" class="v2-topup-service-tags">
                  <el-tag
                    v-for="service in item.historicalServices"
                    :key="service.id"
                    type="info"
                    effect="plain"
                    :title="servicePath(service)"
                  >
                    {{ service.name }}
                  </el-tag>
                </div>
                <span v-else>-</span>
              </dd>
            </div>
            <div class="v2-topup-mobile-service">
              <dt>当前开通业务</dt>
              <dd>
                <div v-if="item.currentServices.length" class="v2-topup-service-tags">
                  <el-tag
                    v-for="service in item.currentServices"
                    :key="service.id"
                    type="success"
                    effect="plain"
                    :title="servicePath(service)"
                  >
                    {{ service.name }}
                  </el-tag>
                </div>
                <span v-else>-</span>
              </dd>
            </div>
          </dl>
          <footer>
            <span class="v2-topup-updated">{{ formatDate(item.updatedAt) }}</span>
            <div class="v2-topup-mobile-actions">
              <AppButton
                v-if="canAdjustBalance && item.topupRecordCount > 0"
                icon-only
                size="small"
                variant="ghost"
                title="处理可标记被赎回或撤回的礼品卡"
                @click="openReversalDrawer(item)"
              >
                <el-icon><RefreshLeft /></el-icon>
              </AppButton>
              <AppButton
                v-if="canTopup"
                size="small"
                variant="primary"
                title="礼品卡入账"
                @click="openCreditDrawer(item)"
              >
                <el-icon><Plus /></el-icon>
                加卡
              </AppButton>
            </div>
          </footer>
        </article>
        <div v-if="!items.length" class="v2-records-empty">
          <strong>暂无 ID</strong>
          <span>当前筛选条件下没有启用的 ID</span>
          <AppButton variant="ghost" @click="resetFilters">重置筛选</AppButton>
        </div>
      </div>

      <footer class="v2-records-pagination">
        <span>
          共 {{ total }} 条
          <template v-if="evaluatedAt"> · 当前业务计算于 {{ formatTime(evaluatedAt) }}</template>
        </span>
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.pageSize"
          background
          :page-sizes="[10, 20, 50, 100]"
          layout="sizes, prev, pager, next"
          :total="total"
          @current-change="loadWorkbench"
          @size-change="handlePageSizeChange"
        />
      </footer>
    </section>

    <V2FormDrawer
      v-model="creditDrawerVisible"
      title="礼品卡入账"
      size="min(560px, 94vw)"
      confirm-text="确认入账"
      :confirm-disabled="!canConfirmCredit"
      :confirm-loading="creditSubmitting"
      @confirm="openCreditConfirmation"
    >
      <div v-if="selectedAccount" class="v2-topup-credit-entry">
        <section class="v2-topup-credit-entry-target">
          <div>
            <span>目标 ID</span>
            <strong>{{ selectedAccount.appleIdMasked }}</strong>
          </div>
          <div>
            <span>当前余额</span>
            <strong>{{ formatDecimal(selectedAccount.currentBalance) }}</strong>
          </div>
          <el-tag effect="plain">{{ selectedAccount.country.name }}</el-tag>
        </section>

        <el-alert
          title="请手工核对卡号、面值、汇率和供应商；确认后将立即写入余额与成本流水"
          type="info"
          show-icon
          :closable="false"
        />

        <section class="v2-topup-credit-entry-section v2-topup-credit-form">
          <label class="v2-topup-credit-entry-code">
            <span>礼品卡号</span>
            <el-input
              v-model="candidateCode"
              maxlength="64"
              autocomplete="off"
              placeholder="手工输入礼品卡号"
              @blur="normalizeCandidateCode"
            />
          </label>

          <div class="v2-topup-credit-grid">
            <label>
              <span>礼品卡面值</span>
              <el-input
                v-model="creditForm.faceValue"
                inputmode="decimal"
                maxlength="19"
                placeholder="例如 100"
              />
            </label>
            <label>
              <span>卡片汇率</span>
              <el-input
                v-model="creditForm.exchangeRate"
                inputmode="decimal"
                maxlength="19"
                placeholder="例如 7.25"
              />
            </label>
          </div>
          <div class="v2-topup-exchange-source">
            <el-skeleton v-if="exchangeRateLoading" :rows="1" animated />
            <el-alert
              v-else-if="exchangeRateMessage"
              :type="exchangeRateSnapshotId ? 'success' : 'warning'"
              :title="exchangeRateMessage"
              show-icon
              :closable="false"
            />
            <el-tag
              v-if="exchangeRateSnapshotId && exchangeRateWasEdited"
              type="warning"
              effect="plain"
              size="small"
            >
              已人工修改预填汇率
            </el-tag>
          </div>

          <label>
            <span>加卡供应商</span>
            <el-select
              v-model="creditForm.supplierOptionId"
              filterable
              placeholder="选择启用的加卡供应商"
            >
              <el-option
                v-for="option in topupSupplierOptions"
                :key="option.id"
                :label="option.name"
                :value="option.id"
              />
            </el-select>
          </label>
          <el-alert
            v-if="!topupSupplierOptions.length"
            title="暂无启用的加卡供应商，请先到选项设置完成配置"
            type="error"
            show-icon
            :closable="false"
          />

          <label>
            <span>备注</span>
            <el-input
              v-model="creditForm.remark"
              type="textarea"
              :rows="3"
              maxlength="2000"
              show-word-limit
              placeholder="选填，记录采购批次或人工核对说明"
            />
          </label>

          <div class="v2-topup-credit-preview">
            <span>预计人民币成本</span>
            <strong>¥{{ formatDecimal(creditCostPreview) }}</strong>
          </div>
        </section>
      </div>
    </V2FormDrawer>

    <el-drawer
      v-model="reversalDrawerVisible"
      title="可处理礼品卡"
      size="min(620px, 94vw)"
      destroy-on-close
    >
      <div v-if="reversalAccount" class="v2-topup-reversal">
        <section class="v2-topup-credit-entry-target">
          <div>
            <span>目标 ID</span>
            <strong>{{ reversalAccount.appleIdMasked }}</strong>
          </div>
          <div>
            <span>当前余额</span>
            <strong>{{ formatDecimal(reversalAccount.currentBalance) }}</strong>
          </div>
          <el-tag effect="plain">{{ reversalAccount.country.name }}</el-tag>
        </section>

        <el-alert
          v-if="reversalLimited"
          title="当前只显示最近 100 笔可处理礼品卡"
          type="warning"
          show-icon
          :closable="false"
        />

        <el-skeleton v-if="reversalLoading" :rows="6" animated />

        <div v-else-if="reversalError" class="v2-topup-reversal-state">
          <el-alert :title="reversalError" type="error" show-icon :closable="false" />
          <AppButton variant="ghost" @click="loadReversibleGiftCards">重新加载</AppButton>
        </div>

        <el-empty
          v-else-if="!reversibleGiftCards.length"
          description="暂无可执行被赎回或撤回的礼品卡"
        />

        <div v-else class="v2-topup-reversal-list">
          <article
            v-for="giftCard in reversibleGiftCards"
            :key="giftCard.id"
            class="v2-topup-reversal-item"
          >
            <header>
              <div>
                <strong>{{ giftCard.codeMasked }}</strong>
                <span>{{ giftCard.supplier?.name ?? '未记录供应商' }}</span>
              </div>
              <el-tag type="success" effect="plain">已入账</el-tag>
            </header>

            <dl>
              <div>
                <dt>礼品卡面值</dt>
                <dd>{{ formatDecimal(giftCard.faceValue) }}</dd>
              </div>
              <div>
                <dt>原入账成本</dt>
                <dd>¥{{ formatDecimal(giftCard.costAmount) }}</dd>
              </div>
              <div>
                <dt>卡片汇率</dt>
                <dd>{{ formatDecimal(giftCard.exchangeRate, 8) }}</dd>
              </div>
              <div>
                <dt>入账时间</dt>
                <dd>{{ formatDate(giftCard.creditedLedger?.createdAt ?? giftCard.createdAt) }}</dd>
              </div>
            </dl>

            <div v-if="canAdjustBalance" class="v2-topup-reversal-actions">
              <AppButton
                size="small"
                variant="danger"
                :disabled="reversalSubmitting"
                @click="openReversalConfirmation(giftCard, 'redeemed')"
              >
                <el-icon><WarningFilled /></el-icon>
                标记被赎回
              </AppButton>
              <AppButton
                size="small"
                variant="ghost"
                :disabled="reversalSubmitting"
                @click="openReversalConfirmation(giftCard, 'withdrawn')"
              >
                <el-icon><RefreshLeft /></el-icon>
                撤回
              </AppButton>
            </div>
            <el-tag v-else type="info" effect="plain">仅查看，无余额修正权限</el-tag>
          </article>
        </div>
      </div>
    </el-drawer>

    <V2ConfirmDialog
      v-model="creditConfirmationVisible"
      title="确认礼品卡入账"
      :message="creditConfirmationMessage"
      confirm-text="确认并入账"
      :confirm-loading="creditSubmitting"
      @confirm="submitGiftCardCredit"
    />

    <V2ConfirmDialog
      v-model="reversalConfirmationVisible"
      :title="reversalDialogTitle"
      :message="reversalConfirmationMessage"
      :confirm-text="reversalConfirmText"
      :confirm-loading="reversalSubmitting"
      :confirm-disabled="reversalReason.trim().length < 2"
      danger
      @confirm="submitGiftCardReversal"
    >
      <div class="v2-topup-reversal-confirm">
        <p class="v2-confirm-dialog__message">{{ reversalConfirmationMessage }}</p>
        <label>
          <span>处理原因</span>
          <el-input
            v-model="reversalReason"
            type="textarea"
            :rows="3"
            minlength="2"
            maxlength="500"
            show-word-limit
            placeholder="必填，记录供应商反馈或撤回依据"
          />
        </label>
      </div>
    </V2ConfirmDialog>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  DataAnalysis,
  Plus,
  Refresh,
  RefreshLeft,
  Search,
  Tickets,
  WarningFilled
} from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import { useRouter } from 'vue-router';
import { getApiErrorMessage } from '@/api/client';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { idBusinessV2BalancesApi } from '@/v2/api/balances';
import { idBusinessV2ExchangeRatesApi } from '@/v2/api/exchangeRates';
import { useV2ActivationRefresh } from '@/v2/composables/useV2Query';
import V2ConfirmDialog from '@/v2/components/V2ConfirmDialog.vue';
import V2FormDrawer from '@/v2/components/V2FormDrawer.vue';
import V2PageState from '@/v2/components/V2PageState.vue';
import V2WorkbenchTabs from '@/v2/components/V2WorkbenchTabs.vue';
import type { V2OptionSelector } from '@/v2/types/options';
import type {
  V2GiftCardReversalAction,
  V2ReversibleGiftCard,
  V2TopupServiceSummary,
  V2TopupBalancePreset,
  V2TopupWorkbenchItem,
  V2TopupWorkbenchSortBy
} from '@/v2/types/balances';
import '@/v2/styles/records.css';
import '@/v2/styles/topup-workbench.css';

const items = ref<V2TopupWorkbenchItem[]>([]);
const total = ref(0);
const evaluatedAt = ref('');
const loading = ref(false);
const listError = ref('');
const countryOptions = ref<V2OptionSelector[]>([]);
const topupSupplierOptions = ref<V2OptionSelector[]>([]);
const authStore = useAuthStore();
const router = useRouter();
const canTopup = computed(() => hasUserPermission(authStore.user, 'apple.balance.topup'));
const canAdjustBalance = computed(() => hasUserPermission(authStore.user, 'apple.balance.adjust'));
const creditDrawerVisible = ref(false);
const selectedAccount = ref<V2TopupWorkbenchItem | null>(null);
const candidateCode = ref('');
const creditSubmitting = ref(false);
const creditConfirmationVisible = ref(false);
const creditIdempotencyKey = ref('');
const exchangeRateLoading = ref(false);
const exchangeRateMessage = ref('');
const exchangeRateSnapshotId = ref('');
const exchangeRatePrefilledValue = ref('');
const reversalDrawerVisible = ref(false);
const reversalAccount = ref<V2TopupWorkbenchItem | null>(null);
const reversibleGiftCards = ref<V2ReversibleGiftCard[]>([]);
const reversalLoading = ref(false);
const reversalError = ref('');
const reversalLimited = ref(false);
const reversalConfirmationVisible = ref(false);
const pendingReversal = ref<{
  giftCard: V2ReversibleGiftCard;
  action: V2GiftCardReversalAction;
} | null>(null);
const reversalReason = ref('');
const reversalIdempotencyKey = ref('');
const reversalSubmitting = ref(false);
const creditForm = reactive({
  faceValue: '',
  exchangeRate: '',
  supplierOptionId: '',
  remark: ''
});
const normalizedCreditCode = computed(() =>
  candidateCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
);
const creditCostPreview = computed(() => {
  const faceValue = Number(creditForm.faceValue);
  const exchangeRate = Number(creditForm.exchangeRate);
  if (!Number.isFinite(faceValue) || !Number.isFinite(exchangeRate)) return '0';
  return (faceValue * exchangeRate).toFixed(4);
});
const exchangeRateWasEdited = computed(
  () =>
    Boolean(exchangeRateSnapshotId.value) &&
    normalizeDecimalInput(creditForm.exchangeRate) !==
      normalizeDecimalInput(exchangeRatePrefilledValue.value)
);
const canConfirmCredit = computed(
  () =>
    Boolean(selectedAccount.value) &&
    /^[A-Z0-9]{10,64}$/.test(normalizedCreditCode.value) &&
    /[A-Z]/.test(normalizedCreditCode.value) &&
    /\d/.test(normalizedCreditCode.value) &&
    isValidPositiveDecimal(creditForm.faceValue, 4) &&
    isValidPositiveDecimal(creditForm.exchangeRate, 8) &&
    Boolean(creditForm.supplierOptionId) &&
    !creditSubmitting.value
);
const creditConfirmationMessage = computed(() => {
  if (!selectedAccount.value) return '';
  return `确认向 ${selectedAccount.value.appleIdMasked} 入账礼品卡 ${maskGiftCardCode(
    normalizedCreditCode.value
  )}，增加余额 ${creditForm.faceValue}，人民币成本约 ¥${formatDecimal(
    creditCostPreview.value
  )}。确认后将立即写入余额与不可变流水。`;
});
const reversalDialogTitle = computed(() =>
  pendingReversal.value?.action === 'redeemed' ? '确认标记被赎回' : '确认撤回礼品卡'
);
const reversalConfirmText = computed(() =>
  pendingReversal.value?.action === 'redeemed' ? '确认被赎回并扣减' : '确认撤回并扣减'
);
const reversalConfirmationMessage = computed(() => {
  if (!pendingReversal.value || !reversalAccount.value) return '';
  const actionLabel = pendingReversal.value.action === 'redeemed' ? '标记为被赎回' : '撤回';
  return `确认将礼品卡 ${pendingReversal.value.giftCard.codeMasked} ${actionLabel}，并从 ${
    reversalAccount.value.appleIdMasked
  } 扣减余额 ${formatDecimal(
    pendingReversal.value.giftCard.faceValue
  )}。人民币成本将按执行时的移动平均成本结转。`;
});
let loadSequence = 0;
let reversalLoadSequence = 0;

const query = reactive({
  page: 1,
  pageSize: 20,
  countryOptionId: '',
  balancePreset: '' as V2TopupBalancePreset,
  balanceMin: '',
  balanceMax: '',
  onlyNormal: true,
  sortBy: 'sortOrder' as V2TopupWorkbenchSortBy,
  sortOrder: 'asc' as 'asc' | 'desc'
});

async function loadInitialData() {
  const requestSequence = ++loadSequence;
  loading.value = true;
  listError.value = '';
  try {
    const result = await idBusinessV2BalancesApi.bootstrapTopupWorkbench({
      ...query,
      countryOptionId: query.countryOptionId || undefined,
      balancePreset: query.balancePreset || undefined,
      balanceMin: query.balanceMin.trim() || undefined,
      balanceMax: query.balanceMax.trim() || undefined
    });
    if (requestSequence !== loadSequence) return;
    items.value = result.list.items;
    total.value = result.list.total;
    countryOptions.value = result.options.countries;
    topupSupplierOptions.value = result.options.suppliers;
  } catch (error) {
    if (requestSequence !== loadSequence) return;
    listError.value = getApiErrorMessage(error);
  } finally {
    if (requestSequence === loadSequence) loading.value = false;
  }
  if (listError.value) throw new Error(listError.value);
}

async function loadWorkbench() {
  if (query.balancePreset === 'custom') {
    const minimum = query.balanceMin.trim();
    const maximum = query.balanceMax.trim();
    if (!minimum && !maximum) {
      ElMessage.warning('自定义余额范围至少填写一项');
      return;
    }
    if (!isValidBalanceInput(minimum) || !isValidBalanceInput(maximum)) {
      ElMessage.warning('余额必须是最多 4 位小数的非负数字');
      return;
    }
    if (minimum && maximum && Number(minimum) > Number(maximum)) {
      ElMessage.warning('最低余额不能大于最高余额');
      return;
    }
  }

  const requestSequence = ++loadSequence;
  loading.value = true;
  listError.value = '';
  try {
    const result = await idBusinessV2BalancesApi.listTopupWorkbench({
      page: query.page,
      pageSize: query.pageSize,
      countryOptionId: query.countryOptionId || undefined,
      balancePreset: query.balancePreset || undefined,
      balanceMin:
        query.balancePreset === 'custom' ? query.balanceMin.trim() || undefined : undefined,
      balanceMax:
        query.balancePreset === 'custom' ? query.balanceMax.trim() || undefined : undefined,
      onlyNormal: query.onlyNormal,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder
    });
    if (requestSequence !== loadSequence) return;
    items.value = result.items;
    total.value = result.total;
    evaluatedAt.value = result.evaluatedAt;
  } catch (error) {
    if (requestSequence !== loadSequence) return;
    listError.value = getApiErrorMessage(error);
  } finally {
    if (requestSequence === loadSequence) loading.value = false;
  }
}

function handleSearch() {
  query.page = 1;
  void loadWorkbench();
}

function handleFilterChange() {
  query.page = 1;
  void loadWorkbench();
}

function handleBalancePresetChange() {
  if (query.balancePreset !== 'custom') {
    query.balanceMin = '';
    query.balanceMax = '';
    handleFilterChange();
  }
}

function resetFilters() {
  Object.assign(query, {
    page: 1,
    countryOptionId: '',
    balancePreset: '',
    balanceMin: '',
    balanceMax: '',
    onlyNormal: true,
    sortBy: 'sortOrder',
    sortOrder: 'asc'
  });
  void loadWorkbench();
}

function handlePageSizeChange() {
  query.page = 1;
  void loadWorkbench();
}

function handleSortChange(sort: { prop?: string; order?: 'ascending' | 'descending' | null }) {
  const supported = [
    'sortOrder',
    'appleId',
    'currentBalance',
    'balanceCostAmount',
    'updatedAt'
  ] as const;
  query.sortBy =
    sort.prop && supported.includes(sort.prop as (typeof supported)[number])
      ? (sort.prop as V2TopupWorkbenchSortBy)
      : 'sortOrder';
  query.sortOrder = sort.order === 'descending' ? 'desc' : 'asc';
  query.page = 1;
  void loadWorkbench();
}

function openCreditDrawer(account: V2TopupWorkbenchItem) {
  selectedAccount.value = account;
  creditDrawerVisible.value = true;
  creditConfirmationVisible.value = false;
  creditIdempotencyKey.value = createIdempotencyKey();
  candidateCode.value = '';
  Object.assign(creditForm, {
    faceValue: '',
    exchangeRate: '',
    supplierOptionId: '',
    remark: ''
  });
  exchangeRateSnapshotId.value = '';
  exchangeRatePrefilledValue.value = '';
  exchangeRateMessage.value = '';
  void loadEffectiveExchangeRate();
}

async function loadEffectiveExchangeRate() {
  exchangeRateLoading.value = true;
  try {
    const effective = await idBusinessV2ExchangeRatesApi.effective();
    if (
      effective.available &&
      effective.snapshotId &&
      effective.midRateToRmb &&
      effective.averagedAt
    ) {
      exchangeRateSnapshotId.value = effective.snapshotId;
      exchangeRatePrefilledValue.value = effective.midRateToRmb;
      creditForm.exchangeRate = effective.midRateToRmb;
      exchangeRateMessage.value = `已带入 ${formatDate(
        effective.averagedAt
      )} 的双平台中间价 ${formatDecimal(effective.midRateToRmb, 8)}`;
      return;
    }
    exchangeRateMessage.value = effectiveRateUnavailableMessage(effective.reason);
  } catch (error) {
    exchangeRateMessage.value = `自动汇率读取失败：${getApiErrorMessage(error)}。请手工填写并核对。`;
  } finally {
    exchangeRateLoading.value = false;
  }
}

function openAccountRecords(account: V2TopupWorkbenchItem, tab: 'giftCards' | 'ledger') {
  void router.push({
    path: '/v2/records/topups',
    query: {
      tab,
      accountId: account.id,
      accountLabel: account.appleIdMasked
    }
  });
}

function normalizeCandidateCode() {
  candidateCode.value = normalizedCreditCode.value;
}

function openCreditConfirmation() {
  normalizeCandidateCode();
  if (!canConfirmCredit.value) {
    ElMessage.warning('请核对礼品卡号、面值、汇率和供应商');
    return;
  }
  creditConfirmationVisible.value = true;
}

async function submitGiftCardCredit() {
  if (!selectedAccount.value || !canConfirmCredit.value || creditSubmitting.value) return;

  creditSubmitting.value = true;
  try {
    const result = await idBusinessV2BalancesApi.confirmGiftCardCredit(selectedAccount.value.id, {
      code: normalizedCreditCode.value,
      faceValue: creditForm.faceValue.trim(),
      exchangeRate: creditForm.exchangeRate.trim(),
      ...(exchangeRateSnapshotId.value
        ? {
            exchangeRateSnapshotId: exchangeRateSnapshotId.value,
            exchangeRatePrefilledValue: exchangeRatePrefilledValue.value
          }
        : {}),
      supplierOptionId: creditForm.supplierOptionId,
      idempotencyKey: creditIdempotencyKey.value,
      remark: creditForm.remark.trim() || undefined
    });
    ElMessage.success(result.idempotentReplay ? '该请求已经完成，未重复入账' : '礼品卡已确认入账');
    creditConfirmationVisible.value = false;
    creditDrawerVisible.value = false;
    await loadWorkbench();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    creditSubmitting.value = false;
  }
}

function openReversalDrawer(account: V2TopupWorkbenchItem) {
  if (!account.topupRecordCount) return;
  reversalAccount.value = account;
  reversibleGiftCards.value = [];
  reversalError.value = '';
  reversalLimited.value = false;
  pendingReversal.value = null;
  reversalReason.value = '';
  reversalConfirmationVisible.value = false;
  reversalDrawerVisible.value = true;
  void loadReversibleGiftCards();
}

async function loadReversibleGiftCards() {
  const account = reversalAccount.value;
  if (!account) return;

  const requestSequence = ++reversalLoadSequence;
  reversalLoading.value = true;
  reversalError.value = '';
  try {
    const result = await idBusinessV2BalancesApi.listReversibleGiftCards(account.id);
    if (requestSequence !== reversalLoadSequence || reversalAccount.value?.id !== account.id)
      return;
    reversibleGiftCards.value = result.items;
    reversalLimited.value = result.limited;
  } catch (error) {
    if (requestSequence !== reversalLoadSequence || reversalAccount.value?.id !== account.id)
      return;
    reversibleGiftCards.value = [];
    reversalLimited.value = false;
    reversalError.value = getApiErrorMessage(error);
  } finally {
    if (requestSequence === reversalLoadSequence) reversalLoading.value = false;
  }
}

function openReversalConfirmation(
  giftCard: V2ReversibleGiftCard,
  action: V2GiftCardReversalAction
) {
  if (!canAdjustBalance.value) {
    ElMessage.error('当前账号没有余额修正权限');
    return;
  }
  pendingReversal.value = { giftCard, action };
  reversalReason.value = '';
  reversalIdempotencyKey.value = createIdempotencyKey();
  reversalConfirmationVisible.value = true;
}

async function submitGiftCardReversal() {
  const pending = pendingReversal.value;
  const reason = reversalReason.value.trim();
  if (!pending || reversalSubmitting.value) return;
  if (reason.length < 2) {
    ElMessage.warning('处理原因至少填写 2 个字符');
    return;
  }

  reversalSubmitting.value = true;
  try {
    const result = await idBusinessV2BalancesApi.reverseGiftCard(pending.giftCard.id, {
      action: pending.action,
      reason,
      idempotencyKey: reversalIdempotencyKey.value
    });
    if (reversalAccount.value?.id === result.account.id) {
      reversalAccount.value = {
        ...reversalAccount.value,
        currentBalance: result.account.currentBalance,
        balanceCostAmount: result.account.balanceCostAmount,
        balanceChangeCount:
          reversalAccount.value.balanceChangeCount + (result.idempotentReplay ? 0 : 1)
      };
    }
    ElMessage.success(
      result.idempotentReplay
        ? '该反向请求已经完成，未重复扣减'
        : result.action === 'redeemed'
          ? '礼品卡已标记被赎回，余额与成本已扣减'
          : '礼品卡已撤回，余额与成本已扣减'
    );
    reversalConfirmationVisible.value = false;
    pendingReversal.value = null;
    await Promise.all([loadReversibleGiftCards(), loadWorkbench()]);
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    reversalSubmitting.value = false;
  }
}

function createIdempotencyKey() {
  return globalThis.crypto.randomUUID();
}

function normalizeDecimalInput(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toFixed(8) : value.trim();
}

function effectiveRateUnavailableMessage(reason: string | null) {
  if (reason === 'latest_attempt_failed') {
    return '最新一次双平台采集失败，历史成功值已过期。请手工填写并核对汇率。';
  }
  if (reason === 'stale') {
    return '最近成功汇率已过期，不会自动带入。请手工填写并核对汇率。';
  }
  if (reason === 'emergency_disabled') {
    return '汇率网络采集已关闭，请手工填写并核对汇率。';
  }
  if (reason === 'collection_in_progress') {
    return '首次双平台汇率仍在采集中，请稍后重试或手工填写并核对。';
  }
  return '暂无有效的双平台汇率，请手工填写并核对汇率。';
}

function maskGiftCardCode(value: string) {
  if (value.length < 8) return value;
  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}

function isValidPositiveDecimal(value: string, scale: number) {
  const normalized = value.trim();
  if (!new RegExp(`^\\d+(\\.\\d{1,${scale}})?$`).test(normalized)) return false;
  return Number(normalized) > 0;
}

function formatDecimal(value: string, maximumFractionDigits = 4) {
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString('zh-CN', { maximumFractionDigits })
    : value;
}

function isValidBalanceInput(value: string) {
  return !value || /^\d+(\.\d{1,4})?$/.test(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date(value));
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(new Date(value));
}

function servicePath(service: V2TopupServiceSummary) {
  return service.parent ? `${service.parent.name} / ${service.name}` : service.name;
}

function formatElapsed(value: string | null) {
  if (!value) return '-';
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  const hours = Math.floor(elapsed / 3_600_000);
  if (hours < 48) {
    return `${Math.max(1, hours)} 小时前`;
  }
  return `${Math.max(2, Math.floor(hours / 24))} 天前`;
}

const { hasLoadedOnce, isInitialLoading } = useV2ActivationRefresh({
  scope: 'balances',
  tier: 'critical',
  load: loadInitialData
});
</script>
