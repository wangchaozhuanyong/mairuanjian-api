<template>
  <section class="v2-records-page">
    <V2StatusStrip
      :items="renewalStatusStripItems"
      :active-key="query.dueStatus"
      aria-label="当前页续费到期分布"
      @select="selectDueStatus"
    />

    <section class="v2-records-toolbar v2-renewals-toolbar" aria-label="续费记录筛选">
      <el-input
        v-model="query.keyword"
        clearable
        placeholder="订单、客户、ID账号、网站账号"
        aria-label="搜索续费记录"
        @keyup.enter="handleSearch"
        @clear="handleSearch"
      />
      <el-select
        v-model="query.dueStatus"
        clearable
        placeholder="全部到期状态"
        aria-label="筛选到期状态"
        @change="handleFilterChange"
      >
        <el-option
          v-for="option in dueStatusOptions"
          :key="option.value"
          :label="option.label"
          :value="option.value"
        />
      </el-select>
      <V2FilterDisclosure>
        <el-select
          v-model="query.customerId"
          clearable
          filterable
          placeholder="全部客户"
          aria-label="筛选客户"
          @change="handleFilterChange"
        >
          <el-option
            v-for="option in filterOptions.customers"
            :key="option.id"
            :label="option.name"
            :value="option.id"
          />
        </el-select>
        <el-select
          v-model="query.serviceOptionId"
          clearable
          filterable
          placeholder="全部业务"
          aria-label="筛选业务"
          @change="handleFilterChange"
        >
          <el-option
            v-for="option in filterOptions.services"
            :key="option.id"
            :label="serviceLabel(option)"
            :value="option.id"
          />
        </el-select>
        <el-select
          v-model="query.accountId"
          clearable
          filterable
          placeholder="全部 ID"
          aria-label="筛选苹果 ID"
          @change="handleFilterChange"
        >
          <el-option
            v-for="option in filterOptions.accounts"
            :key="option.id"
            :label="option.appleIdMasked"
            :value="option.id"
          />
        </el-select>
        <el-date-picker
          v-model="dueRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          range-separator="至"
          start-placeholder="到期开始"
          end-placeholder="到期结束"
          aria-label="筛选到期日期"
          @change="handleFilterChange"
        />
      </V2FilterDisclosure>
      <div class="v2-records-toolbar__actions">
        <AppButton variant="ghost" :loading="loading" title="刷新续费记录" @click="loadWorkbench">
          <el-icon><Refresh /></el-icon>
          刷新
        </AppButton>
        <AppButton variant="primary" @click="handleSearch">
          <el-icon><Search /></el-icon>
          查询
        </AppButton>
      </div>
    </section>

    <V2AsyncRegion
      :loading="loading || isInitialLoading"
      :resolved="hasLoadedOnce"
      :error="listError"
      loading-title="正在加载续费记录"
      refreshing-title="正在更新续费记录"
      error-title="续费记录加载失败"
      @retry="loadWorkbench"
    >
      <section class="v2-records-list">
        <el-table
          :aria-busy="loading"
          scrollbar-always-on
          show-overflow-tooltip
          class="v2-records-table"
          :data="items"
          row-key="id"
          @sort-change="handleSortChange"
        >
          <template #empty>
            <div class="v2-records-empty">
              <strong>暂无续费待办</strong>
              <span>当前没有 7 天内到期或已经到期的开通记录</span>
            </div>
          </template>

          <el-table-column
            prop="customer"
            label="客户"
            min-width="120"
            fixed="left"
            sortable="custom"
          >
            <template #default="{ row }">{{ row.customer.name }}</template>
          </el-table-column>
          <el-table-column prop="account" label="ID账号" min-width="165" sortable="custom">
            <template #default="{ row }">{{ row.account.appleIdMasked }}</template>
          </el-table-column>
          <el-table-column label="国家" min-width="105">
            <template #default="{ row }">{{ row.account.country.name }}</template>
          </el-table-column>
          <el-table-column label="客户网站账号" min-width="150">
            <template #default="{ row }">{{ row.maskedWebsiteAccount || '-' }}</template>
          </el-table-column>
          <el-table-column prop="currentBalance" label="ID余额" min-width="92" sortable="custom">
            <template #default="{ row }">
              <strong class="v2-renewal-balance">{{
                formatDecimal(row.account.currentBalance)
              }}</strong>
            </template>
          </el-table-column>
          <el-table-column prop="service" label="当前业务" min-width="125" sortable="custom">
            <template #default="{ row }">{{ row.service.name }}</template>
          </el-table-column>
          <el-table-column prop="dueAt" label="到期时间" min-width="150" sortable="custom">
            <template #default="{ row }">{{ formatDate(row.dueAt) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="116" fixed="right">
            <template #default="{ row }">
              <el-tag :type="statusType(row.status.code)" effect="plain">
                {{ row.status.label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="126" fixed="right">
            <template #default="{ row }">
              <el-tooltip
                :disabled="!row.pendingLegacyOperation"
                content="该 ID 还有旧任务待处理，需先关闭旧任务"
              >
                <span>
                  <AppButton
                    v-if="canRenew"
                    size="small"
                    variant="primary"
                    :disabled="Boolean(row.pendingLegacyOperation)"
                    title="录入续费订单"
                    @click="openRenewalDrawer(row)"
                  >
                    <el-icon><CirclePlus /></el-icon>
                    续费
                  </AppButton>
                  <span v-else>-</span>
                </span>
              </el-tooltip>
            </template>
          </el-table-column>
        </el-table>

        <div class="v2-records-mobile-list">
          <article v-for="item in items" :key="item.id" class="v2-records-mobile-item">
            <header>
              <div>
                <strong>{{ item.customer.name }}</strong>
                <span>{{ item.service.name }}</span>
              </div>
              <el-tag :type="statusType(item.status.code)" effect="plain">
                {{ item.status.label }}
              </el-tag>
            </header>
            <dl>
              <div>
                <dt>ID账号</dt>
                <dd>{{ item.account.appleIdMasked }}</dd>
              </div>
              <div>
                <dt>ID余额</dt>
                <dd>{{ formatDecimal(item.account.currentBalance) }}</dd>
              </div>
              <div>
                <dt>网站账号</dt>
                <dd>{{ item.maskedWebsiteAccount || '-' }}</dd>
              </div>
              <div>
                <dt>到期时间</dt>
                <dd>{{ formatDate(item.dueAt) }}</dd>
              </div>
            </dl>
            <footer>
              <span>{{ item.orderNo }}</span>
              <AppButton
                v-if="canRenew"
                size="small"
                variant="primary"
                :disabled="Boolean(item.pendingLegacyOperation)"
                title="录入续费订单"
                @click="openRenewalDrawer(item)"
              >
                <el-icon><CirclePlus /></el-icon>
                续费
              </AppButton>
            </footer>
          </article>
          <div v-if="!items.length" class="v2-records-empty">
            <strong>暂无续费待办</strong>
            <span>当前筛选条件下没有数据</span>
          </div>
        </div>

        <footer class="v2-records-pagination">
          <span>
            共 {{ total }} 条
            <template v-if="evaluatedAt"> · 状态计算于 {{ formatTime(evaluatedAt) }}</template>
          </span>
          <el-pagination
            v-model:current-page="query.page"
            v-model:page-size="query.pageSize"
            v-pagination-label
            background
            :page-sizes="[10, 20, 50, 100]"
            layout="sizes, prev, pager, next"
            :total="total"
            @current-change="loadWorkbench"
            @size-change="handlePageSizeChange"
          />
        </footer>
      </section>
    </V2AsyncRegion>

    <V2FormDrawer
      v-model="drawerVisible"
      title="录入续费订单"
      size="min(660px, 96vw)"
      confirm-text="核对并续费"
      :confirm-disabled="!canSubmitRenewal"
      :confirm-loading="submitting"
      @confirm="openConfirmation"
    >
      <div v-if="selectedRenewal" class="v2-renewal-open">
        <section class="v2-renewal-open__target">
          <div>
            <span>客户</span>
            <strong>{{ selectedRenewal.customer.name }}</strong>
          </div>
          <div>
            <span>客户 ID</span>
            <strong>{{ selectedRenewal.customer.id }}</strong>
          </div>
          <div>
            <span>Apple ID</span>
            <strong>{{ selectedRenewal.account.appleIdMasked }}</strong>
          </div>
          <div>
            <span>国家</span>
            <strong>{{ selectedRenewal.account.country.name }}</strong>
          </div>
          <div>
            <span>客户网站账号</span>
            <strong>{{ selectedRenewal.maskedWebsiteAccount || '-' }}</strong>
          </div>
          <div>
            <span>当前系统余额</span>
            <strong>{{ formatDecimal(selectedRenewal.account.currentBalance) }}</strong>
          </div>
        </section>

        <section class="v2-renewal-open__form">
          <label>
            <span>续费业务</span>
            <el-select
              v-model="form.serviceOptionId"
              filterable
              aria-label="选择续费业务"
              placeholder="请选择本次续费业务"
              :loading="optionsLoading"
            >
              <el-option
                v-for="option in availableServices"
                :key="option.id"
                :label="manualServiceLabel(option)"
                :value="option.id"
              />
            </el-select>
          </label>

          <div class="v2-renewal-open__grid">
            <label>
              <span>客户实收金额</span>
              <el-input
                v-model="form.receivedAmount"
                inputmode="decimal"
                maxlength="19"
                aria-label="续费客户实收金额"
                placeholder="例如 100"
              />
            </label>
            <label>
              <span>
                {{
                  selectedManualService?.currencyCode
                    ? `扣减 ID 余额（${selectedManualService.currencyCode}）`
                    : '扣减 ID 余额'
                }}
              </span>
              <el-input
                v-model="form.balanceAmount"
                inputmode="decimal"
                maxlength="19"
                aria-label="续费扣减 ID 余额"
                placeholder="例如 10"
              />
            </label>
          </div>

          <div class="v2-renewal-open__grid">
            <label>
              <span>结算平台</span>
              <el-select
                v-model="form.settlementPlatformOptionId"
                clearable
                filterable
                aria-label="续费结算平台"
                placeholder="无"
                :loading="optionsLoading"
                @change="handleSettlementPlatformChange"
              >
                <el-option
                  v-for="option in options.settlementPlatforms"
                  :key="option.id"
                  :label="option.name"
                  :value="option.id"
                />
              </el-select>
            </label>
            <label>
              <span>平台订单号</span>
              <el-input
                v-model="form.platformOrderNo"
                maxlength="160"
                :disabled="!form.settlementPlatformOptionId"
                aria-label="续费平台订单号"
                placeholder="选填"
              />
            </label>
          </div>

          <div class="v2-renewal-open__grid">
            <label>
              <span>续费开始时间</span>
              <el-date-picker
                v-model="form.openedAt"
                type="datetime"
                format="YYYY-MM-DD HH:mm"
                aria-label="续费开始时间"
                placeholder="选择开始时间"
                @change="handleRenewalOpenedAtChange"
              />
            </label>
            <label>
              <span>续费到期时间</span>
              <el-date-picker
                v-model="form.dueAt"
                type="datetime"
                format="YYYY-MM-DD HH:mm"
                aria-label="续费到期时间"
                placeholder="选择到期时间"
              />
            </label>
          </div>

          <label>
            <span>备注</span>
            <el-input
              v-model="form.remark"
              type="textarea"
              :rows="3"
              maxlength="2000"
              show-word-limit
              aria-label="续费备注"
              placeholder="选填"
            />
          </label>

          <el-alert
            v-if="optionsError"
            :title="optionsError"
            type="error"
            show-icon
            :closable="false"
          />

          <div class="v2-renewal-open__preview">
            <div>
              <span>预计平台手续费</span>
              <strong>¥{{ formatDecimal(platformFeePreview) }}</strong>
            </div>
            <div>
              <span>续费后 ID 余额</span>
              <strong>{{ formatDecimal(balanceAfterPreview) }}</strong>
            </div>
          </div>
        </section>
      </div>
    </V2FormDrawer>

    <V2ConfirmDialog
      v-model="confirmationVisible"
      title="确认续费并扣减余额"
      :message="confirmationMessage"
      confirm-text="确认续费"
      :confirm-loading="submitting"
      @confirm="submitRenewal"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { CirclePlus, Refresh, Search } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import { getApiErrorMessage } from '@/api/client';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { idBusinessV2RenewalsApi } from '@/v2/api/renewals';
import { useV2ModuleRefresh } from '@/v2/composables/useV2Query';
import V2ConfirmDialog from '@/v2/components/V2ConfirmDialog.vue';
import V2FormDrawer from '@/v2/components/V2FormDrawer.vue';
import V2AsyncRegion from '@/v2/components/V2AsyncRegion.vue';
import V2FilterDisclosure from '@/v2/components/V2FilterDisclosure.vue';
import V2StatusStrip, { type V2StatusStripItem } from '@/v2/components/V2StatusStrip.vue';
import type {
  V2ManualRenewalOptions,
  V2RenewalDueStatus,
  V2RenewalFilterOptions,
  V2RenewalWorkbenchItem,
  V2RenewalWorkbenchQuery
} from '@/v2/types/renewals';
import { calculateOneMonthInclusiveDueAt } from '@/v2/utils/subscriptionPeriod';
import '@/v2/styles/records.css';
import '@/v2/styles/renewals.css';

const dueStatusOptions: Array<{ value: V2RenewalDueStatus; label: string }> = [
  { value: 'due_within_1_hour', label: '1小时内到期' },
  { value: 'due_within_23_hours', label: '23小时内到期' },
  { value: 'due_within_7_days', label: '7天内到期' },
  { value: 'expired', label: '已到期' }
];

const authStore = useAuthStore();
const canRenew = computed(
  () =>
    hasUserPermission(authStore.user, 'apple.renewal_task.update') &&
    hasUserPermission(authStore.user, 'apple.order.create')
);
const items = ref<V2RenewalWorkbenchItem[]>([]);
const total = ref(0);
const evaluatedAt = ref('');
const loading = ref(false);
const listError = ref('');
const dueRange = ref<[string, string] | []>([]);
const filterOptions = reactive<V2RenewalFilterOptions>({
  customers: [],
  accounts: [],
  services: []
});
const options = reactive<V2ManualRenewalOptions>({
  settlementPlatforms: [],
  services: []
});
const optionsLoading = ref(false);
const optionsError = ref('');
const drawerVisible = ref(false);
const confirmationVisible = ref(false);
const submitting = ref(false);
const selectedRenewal = ref<V2RenewalWorkbenchItem | null>(null);
const idempotencyKey = ref('');
const form = reactive({
  serviceOptionId: '',
  settlementPlatformOptionId: '',
  platformOrderNo: '',
  receivedAmount: '',
  balanceAmount: '',
  openedAt: null as Date | null,
  dueAt: null as Date | null,
  remark: ''
});
const query = reactive({
  page: 1,
  pageSize: 20,
  keyword: '',
  customerId: '',
  serviceOptionId: '',
  accountId: '',
  dueStatus: '' as V2RenewalDueStatus | '',
  sortBy: 'dueAt' as NonNullable<V2RenewalWorkbenchQuery['sortBy']>,
  sortOrder: 'asc' as 'asc' | 'desc'
});
let loadSequence = 0;

const availableServices = computed(() => {
  const countryId = selectedRenewal.value?.account.country.id;
  if (!countryId) return [];
  return options.services.filter((service) => service.country?.id === countryId);
});
const selectedManualService = computed(
  () => availableServices.value.find((service) => service.id === form.serviceOptionId) ?? null
);
const selectedPlatform = computed(
  () =>
    options.settlementPlatforms.find(
      (platform) => platform.id === form.settlementPlatformOptionId
    ) ?? null
);
const platformFeePreview = computed(() => {
  const receivedAmount = Number(form.receivedAmount);
  const platform = selectedPlatform.value;
  if (!platform || !Number.isFinite(receivedAmount) || receivedAmount < 0) return '0.0000';
  return (
    Number(platform.fixedFee) +
    (receivedAmount * Number(platform.percentageFee)) / 100
  ).toFixed(4);
});
const balanceAfterPreview = computed(() => {
  const currentBalance = Number(selectedRenewal.value?.account.currentBalance ?? '');
  const balanceAmount = Number(form.balanceAmount);
  if (!Number.isFinite(currentBalance) || !Number.isFinite(balanceAmount)) return '0.0000';
  return (currentBalance - balanceAmount).toFixed(4);
});
const canSubmitRenewal = computed(() => {
  const renewal = selectedRenewal.value;
  if (
    !renewal ||
    renewal.pendingLegacyOperation ||
    !form.serviceOptionId ||
    !form.openedAt ||
    !form.dueAt ||
    optionsLoading.value ||
    Boolean(optionsError.value) ||
    submitting.value
  ) {
    return false;
  }
  const sourceDueAt = renewal.dueAt ? new Date(renewal.dueAt) : null;
  const balanceAmount = Number(form.balanceAmount);
  const currentBalance = Number(renewal.account.currentBalance);
  return (
    availableServices.value.some((service) => service.id === form.serviceOptionId) &&
    isValidNonNegativeDecimal(form.receivedAmount, 4) &&
    isValidPositiveDecimal(form.balanceAmount, 4) &&
    Number.isFinite(balanceAmount) &&
    Number.isFinite(currentBalance) &&
    balanceAmount <= currentBalance &&
    (!form.platformOrderNo.trim() || Boolean(form.settlementPlatformOptionId)) &&
    (!sourceDueAt || form.openedAt.getTime() >= sourceDueAt.getTime()) &&
    form.dueAt.getTime() > form.openedAt.getTime() &&
    form.dueAt.getTime() > Date.now()
  );
});
const renewalStatusStripItems = computed<V2StatusStripItem[]>(() => {
  const counts = new Map<V2RenewalDueStatus, number>();
  for (const item of items.value) {
    counts.set(item.status.code, (counts.get(item.status.code) ?? 0) + 1);
  }
  const tones: Record<V2RenewalDueStatus, V2StatusStripItem['tone']> = {
    due_within_1_hour: 'danger',
    due_within_23_hours: 'warning',
    due_within_7_days: 'primary',
    expired: 'danger'
  };
  return dueStatusOptions.map((option) => ({
    key: option.value,
    label: option.value === 'expired' ? option.label : option.label.replace('到期', ''),
    count: counts.get(option.value) ?? 0,
    tone: tones[option.value]
  }));
});
const confirmationMessage = computed(() => {
  const renewal = selectedRenewal.value;
  const service = availableServices.value.find((item) => item.id === form.serviceOptionId);
  if (!renewal || !service || !form.openedAt || !form.dueAt) return '';
  return `确认给客户“${renewal.customer.name}”的 ${renewal.account.appleIdMasked} 续费“${
    service.name
  }”，立即扣减系统 ID 余额 ${form.balanceAmount}，余额将变为 ${balanceAfterPreview.value}，并生成已完成订单和续费记录。`;
});

async function loadInitialData() {
  const sequence = ++loadSequence;
  loading.value = true;
  listError.value = '';
  try {
    const result = await idBusinessV2RenewalsApi.bootstrapWorkbench({
      ...query,
      keyword: query.keyword.trim() || undefined,
      customerId: query.customerId || undefined,
      serviceOptionId: query.serviceOptionId || undefined,
      accountId: query.accountId || undefined,
      dueStatus: query.dueStatus || undefined,
      dueFrom: dueRange.value[0] || undefined,
      dueTo: dueRange.value[1] || undefined
    });
    if (sequence !== loadSequence) return;
    items.value = result.list.items;
    total.value = result.list.total;
    evaluatedAt.value = result.list.evaluatedAt;
    Object.assign(filterOptions, result.options.filters);
    if (result.options.manualRenewal) {
      Object.assign(options, result.options.manualRenewal);
    }
  } catch (error) {
    if (sequence !== loadSequence) return;
    listError.value = getApiErrorMessage(error);
  } finally {
    if (sequence === loadSequence) loading.value = false;
  }
  if (listError.value) throw new Error(listError.value);
}

const { hasLoadedOnce, isInitialLoading } = useV2ModuleRefresh({
  moduleKey: 'renewal-workbench',
  scope: 'renewals',
  load: loadInitialData
});

async function loadManualRenewalOptions() {
  optionsLoading.value = true;
  optionsError.value = '';
  try {
    Object.assign(options, await idBusinessV2RenewalsApi.listManualRenewalOptions());
    if (drawerVisible.value && !form.balanceAmount) {
      applySelectedServiceAmount();
    }
  } catch (error) {
    optionsError.value = getApiErrorMessage(error);
  } finally {
    optionsLoading.value = false;
  }
}

async function loadWorkbench() {
  const sequence = ++loadSequence;
  loading.value = true;
  listError.value = '';
  try {
    const result = await idBusinessV2RenewalsApi.listWorkbench({
      ...query,
      keyword: query.keyword.trim() || undefined,
      customerId: query.customerId || undefined,
      serviceOptionId: query.serviceOptionId || undefined,
      accountId: query.accountId || undefined,
      dueStatus: query.dueStatus || undefined,
      dueFrom: dueRange.value[0] || undefined,
      dueTo: dueRange.value[1] || undefined
    });
    if (sequence !== loadSequence) return;
    items.value = result.items;
    total.value = result.total;
    evaluatedAt.value = result.evaluatedAt;
  } catch (error) {
    if (sequence !== loadSequence) return;
    listError.value = getApiErrorMessage(error);
  } finally {
    if (sequence === loadSequence) loading.value = false;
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

function selectDueStatus(key: string) {
  const dueStatus = key as V2RenewalDueStatus;
  query.dueStatus = query.dueStatus === dueStatus ? '' : dueStatus;
  handleFilterChange();
}

function handlePageSizeChange() {
  query.page = 1;
  void loadWorkbench();
}

function handleSortChange(sort: { prop?: string; order?: 'ascending' | 'descending' | null }) {
  const supported: Array<NonNullable<V2RenewalWorkbenchQuery['sortBy']>> = [
    'customer',
    'account',
    'currentBalance',
    'service',
    'openedAt',
    'dueAt'
  ];
  query.sortBy = supported.includes(sort.prop as NonNullable<V2RenewalWorkbenchQuery['sortBy']>)
    ? (sort.prop as NonNullable<V2RenewalWorkbenchQuery['sortBy']>)
    : 'dueAt';
  query.sortOrder = sort.order === 'descending' ? 'desc' : 'asc';
  query.page = 1;
  void loadWorkbench();
}

function openRenewalDrawer(renewal: V2RenewalWorkbenchItem) {
  if (!canRenew.value || renewal.pendingLegacyOperation) return;
  const now = new Date();
  now.setSeconds(0, 0);
  const sourceDueAt = renewal.dueAt ? new Date(renewal.dueAt) : now;
  const openedAt = new Date(Math.max(now.getTime(), sourceDueAt.getTime()));

  selectedRenewal.value = renewal;
  idempotencyKey.value = globalThis.crypto.randomUUID();
  Object.assign(form, {
    serviceOptionId: renewal.service.id,
    settlementPlatformOptionId: '',
    platformOrderNo: '',
    receivedAmount: '',
    balanceAmount: '',
    openedAt,
    dueAt: calculateOneMonthInclusiveDueAt(openedAt),
    remark: ''
  });
  applySelectedServiceAmount();
  drawerVisible.value = true;
  confirmationVisible.value = false;
  if (!options.services.length || optionsError.value) void loadManualRenewalOptions();
}

function handleRenewalOpenedAtChange(openedAt: Date | null) {
  form.dueAt = openedAt ? calculateOneMonthInclusiveDueAt(openedAt) : null;
}

function handleSettlementPlatformChange() {
  if (!form.settlementPlatformOptionId) form.platformOrderNo = '';
}

function applySelectedServiceAmount() {
  const amount = selectedManualService.value?.businessAmount ?? '';
  form.balanceAmount = isValidPositiveDecimal(amount, 4) ? amount : '';
}

function openConfirmation() {
  if (!canSubmitRenewal.value) {
    ElMessage.warning('请核对续费业务、金额、ID余额和续费周期');
    return;
  }
  confirmationVisible.value = true;
}

async function submitRenewal() {
  const renewal = selectedRenewal.value;
  if (!renewal || !form.openedAt || !form.dueAt || !canSubmitRenewal.value || submitting.value) {
    return;
  }
  submitting.value = true;
  try {
    const result = await idBusinessV2RenewalsApi.createManualRenewal(renewal.id, {
      serviceOptionId: form.serviceOptionId,
      settlementPlatformOptionId: form.settlementPlatformOptionId || null,
      platformOrderNo: form.platformOrderNo.trim() || null,
      receivedAmount: form.receivedAmount.trim(),
      balanceAmount: form.balanceAmount.trim(),
      openedAt: form.openedAt.toISOString(),
      dueAt: form.dueAt.toISOString(),
      idempotencyKey: idempotencyKey.value,
      remark: form.remark.trim() || null
    });
    ElMessage.success(
      result.idempotentReplay
        ? `续费订单 ${result.order.orderNo} 已处理，未重复扣款`
        : `续费完成，ID 余额 ${formatDecimal(result.balance.before)} → ${formatDecimal(
            result.balance.after
          )}`
    );
    confirmationVisible.value = false;
    drawerVisible.value = false;
    await loadWorkbench();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    submitting.value = false;
  }
}

function serviceLabel(service: V2RenewalFilterOptions['services'][number]) {
  return service.parent ? `${service.parent.name} / ${service.name}` : service.name;
}

function manualServiceLabel(service: V2ManualRenewalOptions['services'][number]) {
  const category = service.category ? `${service.category.name} / ` : '';
  return `${category}${service.name} / ${formatDecimal(service.businessAmount)} ${service.currencyCode ?? ''}`;
}

watch(
  () => form.serviceOptionId,
  () => applySelectedServiceAmount()
);

function isValidNonNegativeDecimal(value: string, scale: number) {
  return new RegExp(`^\\d+(\\.\\d{1,${scale}})?$`).test(value.trim());
}

function isValidPositiveDecimal(value: string, scale: number) {
  return isValidNonNegativeDecimal(value, scale) && Number(value) > 0;
}

function formatDecimal(value: string | number | null | undefined) {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed)) return '-';
  return parsed.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4
  });
}

function formatDate(value: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date);
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(date);
}

function statusType(status: V2RenewalDueStatus) {
  if (status === 'expired' || status === 'due_within_1_hour') return 'danger';
  if (status === 'due_within_23_hours') return 'warning';
  return 'info';
}
</script>
