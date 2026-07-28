<template>
  <section class="v2-records-page v2-topup-records">
    <section class="v2-topup-records-tabs" aria-label="加卡记录视图">
      <el-tabs v-model="activeTab" @tab-change="handleTabChange">
        <el-tab-pane label="加卡记录" name="giftCards" />
        <el-tab-pane label="余额变动" name="ledger" />
      </el-tabs>
    </section>

    <section v-if="filters.accountId" class="v2-topup-records-scope" aria-label="当前 ID 记录范围">
      <div>
        <span>当前只显示</span>
        <div class="v2-topup-records-scope__title">
          <strong>{{ filters.accountLabel || '指定 ID' }}</strong>
          <FeatureHelp
            title="记录筛选范围"
            text="完整加卡和余额流水均按该 ID 筛选。"
            placement="right"
          />
        </div>
      </div>
      <AppButton size="small" variant="ghost" title="清除 ID 筛选" @click="clearAccountScope">
        <el-icon><Close /></el-icon>
        清除
      </AppButton>
    </section>

    <section class="v2-topup-records-toolbar" aria-label="加卡记录筛选">
      <el-input
        v-model="filters.keyword"
        clearable
        placeholder="礼品卡尾号、ID、供应商"
        aria-label="搜索加卡记录"
        @keyup.enter="handleSearch"
        @clear="handleSearch"
      />
      <el-select
        v-if="activeTab === 'giftCards'"
        v-model="giftCardQuery.status"
        clearable
        placeholder="全部状态"
        aria-label="筛选礼品卡状态"
        @change="handleFilterChange"
      >
        <el-option label="加卡成功" value="credited" />
        <el-option label="被赎回" value="redeemed" />
        <el-option label="已撤回" value="withdrawn" />
      </el-select>
      <el-select
        v-else
        v-model="ledgerQuery.entryType"
        clearable
        placeholder="全部变动"
        aria-label="筛选余额变动类型"
        @change="handleFilterChange"
      >
        <el-option label="礼品卡入账" value="gift_card_credit" />
        <el-option label="被赎回扣减" value="gift_card_redeemed" />
        <el-option label="撤回扣减" value="gift_card_withdrawal" />
      </el-select>
      <V2FilterDisclosure>
        <el-select
          v-model="filters.countryOptionId"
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
        <el-select
          v-model="filters.supplierOptionId"
          clearable
          placeholder="全部供应商"
          aria-label="筛选供应商"
          @change="handleFilterChange"
        >
          <el-option
            v-for="option in topupSupplierOptions"
            :key="option.id"
            :label="option.name"
            :value="option.id"
          />
        </el-select>
        <el-date-picker
          v-model="filters.dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          range-separator="至"
          aria-label="筛选变动日期"
          @change="handleFilterChange"
        />
      </V2FilterDisclosure>
      <div class="v2-records-toolbar__actions">
        <AppButton icon-only title="应用筛选" @click="handleSearch">
          <el-icon><Search /></el-icon>
        </AppButton>
        <AppButton icon-only title="重置筛选" @click="resetFilters">
          <el-icon><RefreshLeft /></el-icon>
        </AppButton>
        <AppButton icon-only title="刷新数据" :loading="activeLoading" @click="loadActiveTab">
          <el-icon><Refresh /></el-icon>
        </AppButton>
      </div>
    </section>

    <V2AsyncRegion
      :loading="activeLoading || isInitialLoading"
      :resolved="activeResolved"
      :error="activeError"
      :loading-title="activeTab === 'giftCards' ? '正在加载加卡记录' : '正在加载余额变动'"
      :refreshing-title="activeTab === 'giftCards' ? '正在更新加卡记录' : '正在更新余额变动'"
      :error-title="activeTab === 'giftCards' ? '加卡记录加载失败' : '余额变动加载失败'"
      @retry="loadActiveTab"
    >
      <section class="v2-records-list">
        <template v-if="activeTab === 'giftCards'">
          <el-table
            :aria-busy="giftCardLoading"
            scrollbar-always-on
            show-overflow-tooltip
            class="v2-records-table v2-topup-records-table"
            :data="giftCards"
            row-key="id"
            @sort-change="handleGiftCardSortChange"
          >
            <template #empty>
              <div class="v2-records-empty">
                <strong>暂无加卡记录</strong>
                <span>当前筛选条件下没有入账记录</span>
                <AppButton variant="ghost" @click="resetFilters">重置筛选</AppButton>
              </div>
            </template>

            <el-table-column label="序号" width="72" fixed="left">
              <template #default="{ $index }">{{ giftCardRowNumber($index) }}</template>
            </el-table-column>
            <el-table-column label="礼品卡号" min-width="175" fixed="left">
              <template #default="{ row }">
                <strong class="v2-topup-records-code">{{ row.codeMasked }}</strong>
              </template>
            </el-table-column>
            <el-table-column prop="faceValue" label="面值" min-width="95" sortable="custom">
              <template #default="{ row }">{{ formatDecimal(row.faceValue) }}</template>
            </el-table-column>
            <el-table-column prop="exchangeRate" label="卡片汇率" min-width="110" sortable="custom">
              <template #default="{ row }">¥{{ formatDecimal(row.exchangeRate, 8) }}</template>
            </el-table-column>
            <el-table-column label="加入 ID" min-width="190">
              <template #default="{ row }">{{ row.account.appleIdMasked }}</template>
            </el-table-column>
            <el-table-column label="国家" min-width="105">
              <template #default="{ row }">{{ row.account.country.name }}</template>
            </el-table-column>
            <el-table-column label="供应商" min-width="125">
              <template #default="{ row }">{{ row.supplier?.name || '-' }}</template>
            </el-table-column>
            <el-table-column label="加入前余额" min-width="120">
              <template #default="{ row }">
                {{ formatOptionalDecimal(row.creditedLedger?.balanceBefore) }}
              </template>
            </el-table-column>
            <el-table-column label="加入后余额" min-width="120">
              <template #default="{ row }">
                {{ formatOptionalDecimal(row.creditedLedger?.balanceAfter) }}
              </template>
            </el-table-column>
            <el-table-column
              prop="statusChangedAt"
              label="变动时间"
              min-width="165"
              sortable="custom"
            >
              <template #default="{ row }">{{ formatDate(row.statusChangedAt) }}</template>
            </el-table-column>
            <el-table-column prop="status" label="状态" min-width="105" sortable="custom">
              <template #default="{ row }">
                <el-tag :type="giftCardStatusType(row.status)" effect="plain">
                  {{ giftCardStatusLabel(row.status) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="260" fixed="right">
              <template #default="{ row }">
                <div v-if="canAdjustBalance" class="v2-record-actions">
                  <AppButton size="small" variant="ghost" @click="openMetadataDrawer(row)">
                    <el-icon><Edit /></el-icon>
                    修改
                  </AppButton>
                  <template v-if="row.status === 'credited'">
                    <AppButton
                      size="small"
                      variant="soft"
                      @click="openReversalConfirmation(row, 'redeemed')"
                    >
                      <el-icon><CircleClose /></el-icon>
                      被赎回
                    </AppButton>
                    <AppButton
                      size="small"
                      variant="danger"
                      @click="openReversalConfirmation(row, 'withdrawn')"
                    >
                      <el-icon><Back /></el-icon>
                      撤回
                    </AppButton>
                  </template>
                </div>
                <span v-else>-</span>
              </template>
            </el-table-column>
          </el-table>

          <div class="v2-records-mobile-list">
            <article v-for="item in giftCards" :key="item.id" class="v2-records-mobile-item">
              <header>
                <div>
                  <strong>{{ item.codeMasked }}</strong>
                  <span>{{ item.account.appleIdMasked }} / {{ item.account.country.name }}</span>
                </div>
                <el-tag :type="giftCardStatusType(item.status)" effect="plain">
                  {{ giftCardStatusLabel(item.status) }}
                </el-tag>
              </header>
              <dl>
                <div>
                  <dt>面值</dt>
                  <dd>{{ formatDecimal(item.faceValue) }}</dd>
                </div>
                <div>
                  <dt>汇率</dt>
                  <dd>¥{{ formatDecimal(item.exchangeRate, 8) }}</dd>
                </div>
                <div>
                  <dt>供应商</dt>
                  <dd>{{ item.supplier?.name || '-' }}</dd>
                </div>
                <div>
                  <dt>余额变化</dt>
                  <dd>
                    {{ formatOptionalDecimal(item.creditedLedger?.balanceBefore) }} →
                    {{ formatOptionalDecimal(item.creditedLedger?.balanceAfter) }}
                  </dd>
                </div>
              </dl>
              <footer>
                <span>{{ formatDate(item.statusChangedAt) }}</span>
                <div v-if="canAdjustBalance" class="v2-record-actions">
                  <AppButton size="small" variant="ghost" @click="openMetadataDrawer(item)">
                    修改
                  </AppButton>
                  <AppButton
                    v-if="item.status === 'credited'"
                    size="small"
                    variant="soft"
                    @click="openReversalConfirmation(item, 'redeemed')"
                  >
                    被赎回
                  </AppButton>
                  <AppButton
                    v-if="item.status === 'credited'"
                    size="small"
                    variant="danger"
                    @click="openReversalConfirmation(item, 'withdrawn')"
                  >
                    撤回
                  </AppButton>
                </div>
              </footer>
            </article>
            <div v-if="!giftCards.length" class="v2-records-empty">
              <strong>暂无加卡记录</strong>
              <span>当前筛选条件下没有入账记录</span>
            </div>
          </div>

          <footer class="v2-records-pagination">
            <span>共 {{ giftCardTotal }} 条</span>
            <el-pagination
              v-model:current-page="giftCardQuery.page"
              v-model:page-size="giftCardQuery.pageSize"
              v-pagination-label
              background
              :page-sizes="[10, 20, 50, 100]"
              layout="sizes, prev, pager, next"
              :total="giftCardTotal"
              @current-change="loadGiftCards"
              @size-change="handleGiftCardPageSizeChange"
            />
          </footer>
        </template>

        <template v-else>
          <el-table
            :aria-busy="ledgerLoading"
            scrollbar-always-on
            show-overflow-tooltip
            class="v2-records-table v2-topup-ledger-table"
            :data="ledgerEntries"
            row-key="id"
            @sort-change="handleLedgerSortChange"
          >
            <template #empty>
              <div class="v2-records-empty">
                <strong>暂无余额变动</strong>
                <span>当前筛选条件下没有账务流水</span>
                <AppButton variant="ghost" @click="resetFilters">重置筛选</AppButton>
              </div>
            </template>

            <el-table-column label="序号" width="72" fixed="left">
              <template #default="{ $index }">{{ ledgerRowNumber($index) }}</template>
            </el-table-column>
            <el-table-column label="变动类型" min-width="125" fixed="left">
              <template #default="{ row }">
                <el-tag :type="ledgerTypeTag(row.entryType)" effect="plain">
                  {{ ledgerTypeLabel(row.entryType) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="礼品卡" min-width="165">
              <template #default="{ row }">{{ row.giftCard?.codeMasked || '-' }}</template>
            </el-table-column>
            <el-table-column label="ID 账号" min-width="185">
              <template #default="{ row }">{{ row.account.appleIdMasked }}</template>
            </el-table-column>
            <el-table-column label="国家" min-width="105">
              <template #default="{ row }">{{ row.account.country.name }}</template>
            </el-table-column>
            <el-table-column
              prop="balanceAmount"
              label="余额变动"
              min-width="115"
              sortable="custom"
            >
              <template #default="{ row }">
                <strong :class="`v2-ledger-amount--${deltaType(row.balanceDelta)}`">
                  {{ formatSignedDecimal(row.balanceDelta) }}
                </strong>
              </template>
            </el-table-column>
            <el-table-column label="变动前余额" min-width="120">
              <template #default="{ row }">{{ formatDecimal(row.balanceBefore) }}</template>
            </el-table-column>
            <el-table-column label="变动后余额" min-width="120">
              <template #default="{ row }">{{ formatDecimal(row.balanceAfter) }}</template>
            </el-table-column>
            <el-table-column prop="costAmount" label="成本变动" min-width="125" sortable="custom">
              <template #default="{ row }">
                <strong :class="`v2-ledger-amount--${deltaType(row.costDelta)}`">
                  {{ formatSignedCurrency(row.costDelta) }}
                </strong>
              </template>
            </el-table-column>
            <el-table-column label="变动前成本" min-width="125">
              <template #default="{ row }">¥{{ formatDecimal(row.costBefore) }}</template>
            </el-table-column>
            <el-table-column label="变动后成本" min-width="125">
              <template #default="{ row }">¥{{ formatDecimal(row.costAfter) }}</template>
            </el-table-column>
            <el-table-column label="平均成本" min-width="135">
              <template #default="{ row }">
                ¥{{ formatDecimal(row.averageCostAfter, 8) }}
              </template>
            </el-table-column>
            <el-table-column label="关联" min-width="105">
              <template #default="{ row }">
                <el-tag v-if="row.reversalOf" type="warning" effect="plain">反向流水</el-tag>
                <el-tag v-else-if="row.reversedBy" type="info" effect="plain">已反冲</el-tag>
                <span v-else>-</span>
              </template>
            </el-table-column>
            <el-table-column label="操作人" min-width="115">
              <template #default="{ row }">
                {{ row.operator?.displayName || row.operator?.username || '系统' }}
              </template>
            </el-table-column>
            <el-table-column prop="createdAt" label="变动时间" min-width="165" sortable="custom">
              <template #default="{ row }">{{ formatDate(row.createdAt) }}</template>
            </el-table-column>
          </el-table>

          <div class="v2-records-mobile-list">
            <article v-for="item in ledgerEntries" :key="item.id" class="v2-records-mobile-item">
              <header>
                <div>
                  <strong>{{ ledgerTypeLabel(item.entryType) }}</strong>
                  <span>{{ item.account.appleIdMasked }} / {{ item.account.country.name }}</span>
                </div>
                <strong :class="`v2-ledger-amount--${deltaType(item.balanceDelta)}`">
                  {{ formatSignedDecimal(item.balanceDelta) }}
                </strong>
              </header>
              <dl>
                <div>
                  <dt>礼品卡</dt>
                  <dd>{{ item.giftCard?.codeMasked || '-' }}</dd>
                </div>
                <div>
                  <dt>余额快照</dt>
                  <dd>
                    {{ formatDecimal(item.balanceBefore) }} → {{ formatDecimal(item.balanceAfter) }}
                  </dd>
                </div>
                <div>
                  <dt>成本变动</dt>
                  <dd>{{ formatSignedCurrency(item.costDelta) }}</dd>
                </div>
                <div>
                  <dt>平均成本</dt>
                  <dd>¥{{ formatDecimal(item.averageCostAfter, 8) }}</dd>
                </div>
              </dl>
              <footer>
                <span>{{ formatDate(item.createdAt) }}</span>
                <el-tag v-if="item.reversalOf" type="warning" effect="plain">反向流水</el-tag>
                <el-tag v-else-if="item.reversedBy" type="info" effect="plain">已反冲</el-tag>
              </footer>
            </article>
            <div v-if="!ledgerEntries.length" class="v2-records-empty">
              <strong>暂无余额变动</strong>
              <span>当前筛选条件下没有账务流水</span>
            </div>
          </div>

          <footer class="v2-records-pagination">
            <span>共 {{ ledgerTotal }} 条</span>
            <el-pagination
              v-model:current-page="ledgerQuery.page"
              v-model:page-size="ledgerQuery.pageSize"
              v-pagination-label
              background
              :page-sizes="[10, 20, 50, 100]"
              layout="sizes, prev, pager, next"
              :total="ledgerTotal"
              @current-change="loadBalanceLedger"
              @size-change="handleLedgerPageSizeChange"
            />
          </footer>
        </template>
      </section>
    </V2AsyncRegion>

    <V2FormDrawer
      v-model="metadataDrawerVisible"
      title="修改加卡记录"
      confirm-text="保存非账务信息"
      :confirm-disabled="!selectedGiftCard"
      :confirm-loading="metadataSubmitting"
      @confirm="submitMetadata"
    >
      <div v-if="selectedGiftCard" class="v2-topup-records-metadata">
        <section>
          <span>礼品卡</span>
          <strong>{{ selectedGiftCard.codeMasked }}</strong>
          <small>{{ selectedGiftCard.account.appleIdMasked }}</small>
        </section>
        <el-alert
          title="面值、汇率、成本和余额快照不可修改；账务错误请撤回后重新入账"
          type="warning"
          show-icon
          :closable="false"
        />
        <label>
          <span>供应商</span>
          <el-select
            v-model="metadataForm.supplierOptionId"
            clearable
            placeholder="未设置"
            aria-label="修改供应商"
          >
            <el-option
              v-for="option in topupSupplierOptions"
              :key="option.id"
              :label="option.name"
              :value="option.id"
            />
          </el-select>
        </label>
        <label>
          <span>备注</span>
          <el-input
            v-model="metadataForm.remark"
            type="textarea"
            :rows="4"
            maxlength="2000"
            show-word-limit
            placeholder="记录供应商复核或业务说明"
          />
        </label>
      </div>
    </V2FormDrawer>

    <V2ConfirmDialog
      v-model="reversalDialogVisible"
      :title="reversalDialogTitle"
      :message="reversalMessage"
      :confirm-text="reversalConfirmText"
      :confirm-loading="reversalSubmitting"
      :confirm-disabled="reversalReason.trim().length < 2"
      danger
      @confirm="submitReversal"
    >
      <div class="v2-topup-records-reversal">
        <p>{{ reversalMessage }}</p>
        <el-alert
          title="系统会新增一笔反向流水并保留原始入账，不会删除或覆盖历史记录"
          type="warning"
          show-icon
          :closable="false"
        />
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
  Back,
  CircleClose,
  Close,
  Edit,
  Refresh,
  RefreshLeft,
  Search
} from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import { useRoute, useRouter } from 'vue-router';
import { getApiErrorMessage } from '@/api/client';
import AppButton from '@/components/ui/AppButton.vue';
import FeatureHelp from '@/components/ui/FeatureHelp.vue';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { idBusinessV2BalancesApi } from '@/v2/api/balances';
import { useV2ModuleRefresh } from '@/v2/composables/useV2Query';
import V2ConfirmDialog from '@/v2/components/V2ConfirmDialog.vue';
import V2FormDrawer from '@/v2/components/V2FormDrawer.vue';
import V2AsyncRegion from '@/v2/components/V2AsyncRegion.vue';
import V2FilterDisclosure from '@/v2/components/V2FilterDisclosure.vue';
import type {
  V2BalanceLedgerEntryType,
  V2BalanceLedgerRecord,
  V2BalanceLedgerSortBy,
  V2GiftCardRecord,
  V2GiftCardRecordSortBy,
  V2GiftCardRecordStatus,
  V2GiftCardReversalAction
} from '@/v2/types/balances';
import type { V2OptionSelector } from '@/v2/types/options';
import '@/v2/styles/records.css';
import '@/v2/styles/topup-records.css';

type RecordsTab = 'giftCards' | 'ledger';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const canAdjustBalance = computed(() => hasUserPermission(authStore.user, 'apple.balance.adjust'));
const activeTab = ref<RecordsTab>(readRecordsTab(route.query.tab));
const countryOptions = ref<V2OptionSelector[]>([]);
const topupSupplierOptions = ref<V2OptionSelector[]>([]);
const giftCards = ref<V2GiftCardRecord[]>([]);
const giftCardTotal = ref(0);
const giftCardLoading = ref(false);
const giftCardError = ref('');
const giftCardResolved = ref(false);
const ledgerEntries = ref<V2BalanceLedgerRecord[]>([]);
const ledgerTotal = ref(0);
const ledgerLoading = ref(false);
const ledgerError = ref('');
const ledgerResolved = ref(false);
const metadataDrawerVisible = ref(false);
const metadataSubmitting = ref(false);
const selectedGiftCard = ref<V2GiftCardRecord | null>(null);
const reversalDialogVisible = ref(false);
const reversalSubmitting = ref(false);
const pendingReversal = ref<{
  giftCard: V2GiftCardRecord;
  action: V2GiftCardReversalAction;
} | null>(null);
const reversalReason = ref('');
const reversalIdempotencyKey = ref('');
let giftCardLoadSequence = 0;
let ledgerLoadSequence = 0;

const filters = reactive({
  keyword: '',
  accountId: readAccountId(route.query.accountId),
  accountLabel: readQueryString(route.query.accountLabel, 255),
  countryOptionId: '',
  supplierOptionId: '',
  dateRange: [] as string[]
});
const giftCardQuery = reactive({
  page: 1,
  pageSize: 20,
  status: '' as V2GiftCardRecordStatus | '',
  sortBy: 'statusChangedAt' as V2GiftCardRecordSortBy,
  sortOrder: 'desc' as 'asc' | 'desc'
});
const ledgerQuery = reactive({
  page: 1,
  pageSize: 20,
  entryType: '' as V2BalanceLedgerEntryType | '',
  sortBy: 'createdAt' as V2BalanceLedgerSortBy,
  sortOrder: 'desc' as 'asc' | 'desc'
});
const metadataForm = reactive({
  supplierOptionId: '',
  remark: ''
});

const activeLoading = computed(() =>
  activeTab.value === 'giftCards' ? giftCardLoading.value : ledgerLoading.value
);
const activeError = computed(() =>
  activeTab.value === 'giftCards' ? giftCardError.value : ledgerError.value
);
const activeResolved = computed(() =>
  activeTab.value === 'giftCards' ? giftCardResolved.value : ledgerResolved.value
);
const reversalDialogTitle = computed(() =>
  pendingReversal.value?.action === 'redeemed' ? '确认标记被赎回' : '确认撤回礼品卡'
);
const reversalConfirmText = computed(() =>
  pendingReversal.value?.action === 'redeemed' ? '确认被赎回并扣减' : '确认撤回并扣减'
);
const reversalMessage = computed(() => {
  const pending = pendingReversal.value;
  if (!pending) return '';
  const actionLabel = pending.action === 'redeemed' ? '标记为被赎回' : '撤回';
  return `确认将 ${pending.giftCard.codeMasked} ${actionLabel}，并从 ${
    pending.giftCard.account.appleIdMasked
  } 扣减余额 ${formatDecimal(pending.giftCard.faceValue)}。`;
});

async function loadInitialData() {
  const selectedTab = activeTab.value;
  const requestSequence =
    selectedTab === 'giftCards' ? ++giftCardLoadSequence : ++ledgerLoadSequence;
  if (selectedTab === 'giftCards') {
    giftCardLoading.value = true;
    giftCardError.value = '';
  } else {
    ledgerLoading.value = true;
    ledgerError.value = '';
  }
  try {
    const common = {
      keyword: filters.keyword.trim() || undefined,
      accountId: filters.accountId || undefined,
      countryOptionId: filters.countryOptionId || undefined,
      supplierOptionId: filters.supplierOptionId || undefined,
      dateFrom: filters.dateRange[0] || undefined,
      dateTo: filters.dateRange[1] || undefined
    };
    const result =
      selectedTab === 'giftCards'
        ? await idBusinessV2BalancesApi.bootstrapRecords({
            tab: 'giftCards',
            ...common,
            page: giftCardQuery.page,
            pageSize: giftCardQuery.pageSize,
            status: giftCardQuery.status || undefined,
            sortBy: giftCardQuery.sortBy,
            sortOrder: giftCardQuery.sortOrder
          })
        : await idBusinessV2BalancesApi.bootstrapRecords({
            tab: 'ledger',
            ...common,
            page: ledgerQuery.page,
            pageSize: ledgerQuery.pageSize,
            entryType: ledgerQuery.entryType || undefined,
            sortBy: ledgerQuery.sortBy,
            sortOrder: ledgerQuery.sortOrder
          });
    if (
      (selectedTab === 'giftCards' && requestSequence !== giftCardLoadSequence) ||
      (selectedTab === 'ledger' && requestSequence !== ledgerLoadSequence)
    ) {
      return;
    }
    countryOptions.value = result.options.countries;
    topupSupplierOptions.value = result.options.suppliers;
    if (result.tab === 'giftCards') {
      giftCards.value = result.list.items;
      giftCardTotal.value = result.list.total;
      giftCardResolved.value = true;
    } else {
      ledgerEntries.value = result.list.items;
      ledgerTotal.value = result.list.total;
      ledgerResolved.value = true;
    }
  } catch (error) {
    if (selectedTab === 'giftCards') {
      if (requestSequence === giftCardLoadSequence) {
        giftCardError.value = getApiErrorMessage(error);
      }
    } else if (requestSequence === ledgerLoadSequence) {
      ledgerError.value = getApiErrorMessage(error);
    }
  } finally {
    if (selectedTab === 'giftCards' && requestSequence === giftCardLoadSequence) {
      giftCardLoading.value = false;
    }
    if (selectedTab === 'ledger' && requestSequence === ledgerLoadSequence) {
      ledgerLoading.value = false;
    }
  }
  if (activeError.value) throw new Error(activeError.value);
}

async function loadGiftCards() {
  const requestSequence = ++giftCardLoadSequence;
  giftCardLoading.value = true;
  giftCardError.value = '';
  try {
    const result = await idBusinessV2BalancesApi.listGiftCardRecords({
      page: giftCardQuery.page,
      pageSize: giftCardQuery.pageSize,
      keyword: filters.keyword.trim() || undefined,
      accountId: filters.accountId || undefined,
      countryOptionId: filters.countryOptionId || undefined,
      supplierOptionId: filters.supplierOptionId || undefined,
      status: giftCardQuery.status || undefined,
      dateFrom: filters.dateRange[0] || undefined,
      dateTo: filters.dateRange[1] || undefined,
      sortBy: giftCardQuery.sortBy,
      sortOrder: giftCardQuery.sortOrder
    });
    if (requestSequence !== giftCardLoadSequence) return;
    giftCards.value = result.items;
    giftCardTotal.value = result.total;
    giftCardResolved.value = true;
  } catch (error) {
    if (requestSequence !== giftCardLoadSequence) return;
    giftCardError.value = getApiErrorMessage(error);
  } finally {
    if (requestSequence === giftCardLoadSequence) giftCardLoading.value = false;
  }
}

async function loadBalanceLedger() {
  const requestSequence = ++ledgerLoadSequence;
  ledgerLoading.value = true;
  ledgerError.value = '';
  try {
    const result = await idBusinessV2BalancesApi.listBalanceLedger({
      page: ledgerQuery.page,
      pageSize: ledgerQuery.pageSize,
      keyword: filters.keyword.trim() || undefined,
      accountId: filters.accountId || undefined,
      countryOptionId: filters.countryOptionId || undefined,
      supplierOptionId: filters.supplierOptionId || undefined,
      entryType: ledgerQuery.entryType || undefined,
      dateFrom: filters.dateRange[0] || undefined,
      dateTo: filters.dateRange[1] || undefined,
      sortBy: ledgerQuery.sortBy,
      sortOrder: ledgerQuery.sortOrder
    });
    if (requestSequence !== ledgerLoadSequence) return;
    ledgerEntries.value = result.items;
    ledgerTotal.value = result.total;
    ledgerResolved.value = true;
  } catch (error) {
    if (requestSequence !== ledgerLoadSequence) return;
    ledgerError.value = getApiErrorMessage(error);
  } finally {
    if (requestSequence === ledgerLoadSequence) ledgerLoading.value = false;
  }
}

function loadActiveTab() {
  return activeTab.value === 'giftCards' ? loadGiftCards() : loadBalanceLedger();
}

function handleTabChange() {
  syncRouteScope();
  void loadActiveTab();
}

function handleSearch() {
  giftCardQuery.page = 1;
  ledgerQuery.page = 1;
  void loadActiveTab();
}

function handleFilterChange() {
  handleSearch();
}

function resetFilters() {
  Object.assign(filters, {
    keyword: '',
    countryOptionId: '',
    supplierOptionId: '',
    dateRange: []
  });
  Object.assign(giftCardQuery, {
    page: 1,
    status: '',
    sortBy: 'statusChangedAt',
    sortOrder: 'desc'
  });
  Object.assign(ledgerQuery, {
    page: 1,
    entryType: '',
    sortBy: 'createdAt',
    sortOrder: 'desc'
  });
  void loadActiveTab();
}

function clearAccountScope() {
  filters.accountId = '';
  filters.accountLabel = '';
  giftCardQuery.page = 1;
  ledgerQuery.page = 1;
  syncRouteScope();
  void loadActiveTab();
}

function syncRouteScope() {
  const query: Record<string, string> = { tab: activeTab.value };
  if (filters.accountId) {
    query.accountId = filters.accountId;
    if (filters.accountLabel) query.accountLabel = filters.accountLabel;
  }
  void router.replace({ path: '/v2/records/topups', query });
}

function handleGiftCardPageSizeChange() {
  giftCardQuery.page = 1;
  void loadGiftCards();
}

function handleLedgerPageSizeChange() {
  ledgerQuery.page = 1;
  void loadBalanceLedger();
}

function handleGiftCardSortChange(sort: {
  prop?: string;
  order?: 'ascending' | 'descending' | null;
}) {
  const supported = [
    'faceValue',
    'exchangeRate',
    'costAmount',
    'status',
    'statusChangedAt',
    'createdAt',
    'updatedAt'
  ] as const;
  giftCardQuery.sortBy =
    sort.prop && supported.includes(sort.prop as (typeof supported)[number])
      ? (sort.prop as V2GiftCardRecordSortBy)
      : 'statusChangedAt';
  giftCardQuery.sortOrder = sort.order === 'ascending' ? 'asc' : 'desc';
  giftCardQuery.page = 1;
  void loadGiftCards();
}

function handleLedgerSortChange(sort: {
  prop?: string;
  order?: 'ascending' | 'descending' | null;
}) {
  const supported = [
    'balanceAmount',
    'costAmount',
    'balanceAfter',
    'costAfter',
    'createdAt'
  ] as const;
  ledgerQuery.sortBy =
    sort.prop && supported.includes(sort.prop as (typeof supported)[number])
      ? (sort.prop as V2BalanceLedgerSortBy)
      : 'createdAt';
  ledgerQuery.sortOrder = sort.order === 'ascending' ? 'asc' : 'desc';
  ledgerQuery.page = 1;
  void loadBalanceLedger();
}

function openMetadataDrawer(giftCard: V2GiftCardRecord) {
  selectedGiftCard.value = giftCard;
  metadataForm.supplierOptionId = giftCard.supplierOptionId ?? '';
  metadataForm.remark = giftCard.remark ?? '';
  metadataDrawerVisible.value = true;
}

async function submitMetadata() {
  const giftCard = selectedGiftCard.value;
  if (!giftCard || metadataSubmitting.value) return;

  metadataSubmitting.value = true;
  try {
    await idBusinessV2BalancesApi.updateGiftCardMetadata(giftCard.id, {
      supplierOptionId: metadataForm.supplierOptionId || null,
      remark: metadataForm.remark.trim() || null
    });
    ElMessage.success('供应商和备注已更新，账务字段未变更');
    metadataDrawerVisible.value = false;
    selectedGiftCard.value = null;
    await loadGiftCards();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    metadataSubmitting.value = false;
  }
}

function openReversalConfirmation(giftCard: V2GiftCardRecord, action: V2GiftCardReversalAction) {
  if (!canAdjustBalance.value || giftCard.status !== 'credited') return;
  pendingReversal.value = { giftCard, action };
  reversalReason.value = '';
  reversalIdempotencyKey.value = globalThis.crypto.randomUUID();
  reversalDialogVisible.value = true;
}

async function submitReversal() {
  const pending = pendingReversal.value;
  const reason = reversalReason.value.trim();
  if (!pending || reason.length < 2 || reversalSubmitting.value) return;

  reversalSubmitting.value = true;
  try {
    const result = await idBusinessV2BalancesApi.reverseGiftCard(pending.giftCard.id, {
      action: pending.action,
      reason,
      idempotencyKey: reversalIdempotencyKey.value
    });
    ElMessage.success(
      result.idempotentReplay
        ? '该反向请求已经完成，未重复扣减'
        : result.action === 'redeemed'
          ? '礼品卡已标记被赎回，反向流水已生成'
          : '礼品卡已撤回，反向流水已生成'
    );
    reversalDialogVisible.value = false;
    pendingReversal.value = null;
    await Promise.all([loadGiftCards(), loadBalanceLedger()]);
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    reversalSubmitting.value = false;
  }
}

function giftCardRowNumber(index: number) {
  return (giftCardQuery.page - 1) * giftCardQuery.pageSize + index + 1;
}

function ledgerRowNumber(index: number) {
  return (ledgerQuery.page - 1) * ledgerQuery.pageSize + index + 1;
}

function giftCardStatusLabel(status: V2GiftCardRecordStatus) {
  return {
    credited: '加卡成功',
    redeemed: '被赎回',
    withdrawn: '已撤回'
  }[status];
}

function giftCardStatusType(status: V2GiftCardRecordStatus) {
  return status === 'credited' ? 'success' : status === 'redeemed' ? 'warning' : 'info';
}

function ledgerTypeLabel(entryType: V2BalanceLedgerEntryType) {
  return {
    gift_card_credit: '礼品卡入账',
    gift_card_redeemed: '被赎回扣减',
    gift_card_withdrawal: '撤回扣减',
    order_consumption: '订单扣减',
    order_consumption_reversal: '订单退款恢复',
    opening_balance: '期初余额',
    manual_adjustment: '手工修正'
  }[entryType];
}

function ledgerTypeTag(entryType: V2BalanceLedgerEntryType) {
  return entryType === 'gift_card_credit' || entryType === 'opening_balance'
    ? 'success'
    : entryType === 'gift_card_redeemed' || entryType === 'order_consumption'
      ? 'warning'
      : 'info';
}

function deltaType(value: string) {
  return Number(value) < 0 ? 'debit' : 'credit';
}

function formatSignedDecimal(value: string) {
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  const formatted = formatDecimal(String(Math.abs(number)));
  return number > 0 ? `+${formatted}` : number < 0 ? `-${formatted}` : formatted;
}

function formatSignedCurrency(value: string) {
  const number = Number(value);
  if (!Number.isFinite(number)) return `¥${value}`;
  const formatted = `¥${formatDecimal(String(Math.abs(number)))}`;
  return number > 0 ? `+${formatted}` : number < 0 ? `-${formatted}` : formatted;
}

function formatOptionalDecimal(value?: string) {
  return value === undefined ? '-' : formatDecimal(value);
}

function formatDecimal(value: string, maximumFractionDigits = 4) {
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString('zh-CN', { maximumFractionDigits })
    : value;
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

function readRecordsTab(value: unknown): RecordsTab {
  const normalized = Array.isArray(value) ? value[0] : value;
  return normalized === 'ledger' ? 'ledger' : 'giftCards';
}

function readAccountId(value: unknown) {
  const normalized = readQueryString(value, 36);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    normalized
  )
    ? normalized
    : '';
}

function readQueryString(value: unknown, maximumLength: number) {
  const normalized = Array.isArray(value) ? value[0] : value;
  return typeof normalized === 'string' ? normalized.trim().slice(0, maximumLength) : '';
}

const { isInitialLoading } = useV2ModuleRefresh({
  moduleKey: 'topup-records',
  scope: 'balance-records',
  load: loadInitialData
});
</script>
