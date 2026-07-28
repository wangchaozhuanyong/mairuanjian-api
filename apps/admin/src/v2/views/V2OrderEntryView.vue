<template>
  <section class="v2-order-entry-page">
    <V2WorkbenchTabs />

    <header class="v2-module-header">
      <div>
        <p>工作台 / 工作台-订单录入</p>
        <h1>订单录入</h1>
      </div>
      <div class="v2-order-entry-header-status">
        <el-tag type="success" effect="plain">真实订单</el-tag>
        <el-tag type="primary" effect="plain">真实扣款</el-tag>
      </div>
    </header>

    <V2PageState v-if="isInitialLoading" state="loading" title="正在加载订单录入资料" />
    <V2PageState
      v-else-if="optionsError && !entryOptions.countries.length"
      state="error"
      title="订单录入资料加载失败"
      :message="optionsError"
    >
      <AppButton variant="primary" @click="loadEntryOptions()">重新加载</AppButton>
    </V2PageState>

    <template v-else>
      <el-alert
        v-if="optionsError"
        type="error"
        :title="`订单录入资料后台更新失败：${optionsError}`"
        :closable="false"
        show-icon
      />
      <el-alert
        v-if="!entryOptions.countries.length || !entryOptions.customers.length"
        type="warning"
        :title="emptyConfigurationMessage"
        show-icon
        :closable="false"
      />

      <section class="v2-order-entry-workspace">
        <el-form
          ref="formRef"
          class="v2-order-entry-form"
          :model="form"
          :rules="rules"
          label-position="top"
          status-icon
        >
          <header class="v2-order-entry-section-header">
            <div>
              <h2>订单资料</h2>
              <span>订单号由系统生成</span>
            </div>
            <AppButton
              icon-only
              title="重置表单"
              :disabled="submitting || consuming || hasPendingConsumption"
              @click="resetForm()"
            >
              <el-icon><RefreshLeft /></el-icon>
            </AppButton>
          </header>

          <div class="v2-order-entry-grid">
            <el-form-item label="国家" prop="countryId">
              <el-select
                v-model="form.countryId"
                filterable
                placeholder="选择国家"
                @change="handleCountryChange"
              >
                <el-option
                  v-for="country in entryOptions.countries"
                  :key="country.id"
                  :label="country.name"
                  :value="country.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="业务分类" prop="categoryId">
              <el-select
                v-model="form.categoryId"
                filterable
                :disabled="!form.countryId"
                placeholder="选择分类"
                @change="handleCategoryChange"
              >
                <el-option
                  v-for="category in availableCategories"
                  :key="category.id"
                  :label="category.name"
                  :value="category.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="业务名称" prop="serviceOptionId">
              <el-select
                v-model="form.serviceOptionId"
                filterable
                :disabled="!form.categoryId"
                placeholder="选择业务"
              >
                <el-option
                  v-for="service in availableServices"
                  :key="service.id"
                  :label="`${service.name} / ${formatDecimal(service.businessAmount)} ${service.currencyCode ?? ''}`"
                  :value="service.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="客户" prop="customerId">
              <el-select
                v-model="form.customerId"
                filterable
                remote
                reserve-keyword
                :remote-method="searchCustomers"
                :loading="customerSearching"
                placeholder="搜索并选择客户"
              >
                <el-option
                  v-for="customer in entryOptions.customers"
                  :key="customer.id"
                  :label="customerLabel(customer)"
                  :value="customer.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item
              :label="
                selectedService?.currencyCode
                  ? `消耗余额（${selectedService.currencyCode}）`
                  : '消耗余额'
              "
              prop="balanceAmount"
            >
              <el-input
                v-model="form.balanceAmount"
                inputmode="decimal"
                maxlength="19"
                placeholder="例如 20"
              />
            </el-form-item>

            <el-form-item label="使用 ID" prop="accountId">
              <el-select
                v-model="form.accountId"
                filterable
                :loading="matchingLoading"
                :disabled="!candidateItems.length"
                placeholder="等待自动匹配"
              >
                <el-option
                  v-for="candidate in candidateItems"
                  :key="candidate.id"
                  :label="`${candidate.appleIdMasked} / 余额 ${formatDecimal(candidate.currentBalance)}`"
                  :value="candidate.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="客户网站账号">
              <el-input
                v-model="form.websiteAccount"
                maxlength="255"
                autocomplete="off"
                placeholder="选填"
              />
            </el-form-item>

            <el-form-item label="结算平台">
              <el-select
                v-model="form.settlementPlatformOptionId"
                clearable
                filterable
                placeholder="不使用结算平台"
                @change="handleSettlementPlatformChange"
              >
                <el-option
                  v-for="platform in entryOptions.settlementPlatforms"
                  :key="platform.id"
                  :label="platform.name"
                  :value="platform.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="平台订单号" prop="platformOrderNo">
              <el-input
                v-model="form.platformOrderNo"
                maxlength="160"
                :disabled="!form.settlementPlatformOptionId"
                placeholder="选填"
              />
            </el-form-item>

            <el-form-item label="实收金额" prop="receivedAmount">
              <el-input
                v-model="form.receivedAmount"
                inputmode="decimal"
                maxlength="19"
                placeholder="例如 100"
              />
            </el-form-item>

            <el-form-item label="预计平台手续费">
              <div class="v2-order-entry-readonly">
                <strong>¥{{ platformFeePreview }}</strong>
                <el-tag type="info" effect="plain">服务端复核</el-tag>
              </div>
            </el-form-item>

            <el-form-item label="开通时间" prop="openedAt">
              <el-date-picker
                v-model="form.openedAt"
                type="datetime"
                placeholder="选择开通时间"
                format="YYYY-MM-DD HH:mm"
                @change="handleOpenedAtChange"
              />
            </el-form-item>

            <el-form-item label="到期时间" prop="dueAt">
              <el-date-picker
                v-model="form.dueAt"
                type="datetime"
                placeholder="选择到期时间"
                format="YYYY-MM-DD HH:mm"
              />
            </el-form-item>

            <el-form-item label="备注" class="v2-order-entry-wide">
              <el-input
                v-model="form.remark"
                type="textarea"
                :rows="3"
                maxlength="2000"
                show-word-limit
                placeholder="选填"
              />
            </el-form-item>
          </div>

          <footer class="v2-order-entry-actions">
            <div>
              <span>订单状态</span>
              <strong>待处理</strong>
            </div>
            <AppButton
              variant="primary"
              :loading="submitting"
              :disabled="!canSubmit"
              @click="submitOrder"
            >
              <el-icon><CircleCheck /></el-icon>
              创建并扣减余额
            </AppButton>
          </footer>
        </el-form>

        <aside class="v2-order-entry-candidates" aria-label="自动匹配 ID">
          <header class="v2-order-entry-section-header">
            <div>
              <h2>自动匹配</h2>
              <span>{{ selectedCountry?.name || '未选择国家' }}</span>
            </div>
            <AppButton
              icon-only
              title="重新匹配"
              :loading="matchingLoading"
              :disabled="!canMatch"
              @click="loadCandidates"
            >
              <el-icon><Refresh /></el-icon>
            </AppButton>
          </header>

          <V2PageState v-if="!canMatch" state="empty" title="等待业务和消耗余额" message=" " />
          <V2PageState v-else-if="matchingLoading" state="loading" title="正在匹配可用 ID" />
          <V2PageState
            v-else-if="matchingError"
            state="error"
            title="自动匹配失败"
            :message="matchingError"
          >
            <AppButton variant="ghost" @click="loadCandidates">重新匹配</AppButton>
          </V2PageState>
          <V2PageState
            v-else-if="matchingResult && !candidateItems.length"
            state="empty"
            title="没有可用 ID"
            :message="matchingEmptyMessage"
          />

          <template v-else-if="matchingResult">
            <dl class="v2-order-entry-counts">
              <div>
                <dt>国家启用</dt>
                <dd>{{ matchingResult.counts.activeInCountry }}</dd>
              </div>
              <div>
                <dt>状态正常</dt>
                <dd>{{ matchingResult.counts.normalStatus }}</dd>
              </div>
              <div>
                <dt>余额足够</dt>
                <dd>{{ matchingResult.counts.sufficientBalance }}</dd>
              </div>
              <div>
                <dt>当前可用</dt>
                <dd>{{ matchingResult.counts.available }}</dd>
              </div>
            </dl>

            <el-radio-group v-model="form.accountId" class="v2-order-entry-candidate-list">
              <el-radio
                v-for="candidate in candidateItems"
                :key="candidate.id"
                :value="candidate.id"
                class="v2-order-entry-candidate"
              >
                <span class="v2-order-entry-candidate-main">
                  <strong>{{ candidate.appleIdMasked }}</strong>
                  <small>{{ candidate.country.name }} / {{ candidate.status.name }}</small>
                </span>
                <span class="v2-order-entry-candidate-balance">
                  <strong>{{ formatDecimal(candidate.currentBalance) }}</strong>
                  <small>匹配后 {{ formatDecimal(candidate.balanceAfterMatch) }}</small>
                </span>
              </el-radio>
            </el-radio-group>
          </template>
        </aside>
      </section>

      <el-alert
        v-if="consumptionError"
        type="error"
        title="订单已创建，但余额尚未扣减"
        :description="consumptionError"
        show-icon
        :closable="false"
      />

      <section
        v-if="createdResult"
        class="v2-order-entry-result"
        :class="{ 'v2-order-entry-result--pending': !consumptionResult }"
        aria-live="polite"
      >
        <div>
          <span>已保存订单</span>
          <strong>{{ createdResult.order.orderNo }}</strong>
        </div>
        <div>
          <span>使用 ID</span>
          <strong>{{ createdResult.order.account?.appleIdMasked || '-' }}</strong>
        </div>
        <div>
          <span>余额成本</span>
          <strong>{{
            consumptionResult ? `¥${formatDecimal(consumptionResult.order.balanceCostAmount)}` : '-'
          }}</strong>
        </div>
        <div>
          <span>当前状态</span>
          <strong>{{ consumptionResult ? '已扣余额，待开通记录' : '余额未扣减' }}</strong>
        </div>
        <div v-if="consumptionResult">
          <span>订单利润</span>
          <strong>¥{{ formatDecimal(consumptionResult.order.profitAmount || '0') }}</strong>
        </div>
        <AppButton
          v-if="hasPendingConsumption"
          variant="primary"
          :loading="consuming"
          @click="retryConsumption"
        >
          重新扣减
        </AppButton>
        <AppButton variant="ghost" @click="router.push('/v2/orders')">查看订单</AppButton>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, reactive, ref, watch } from 'vue';
import { CircleCheck, Refresh, RefreshLeft } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import type { FormInstance, FormRules } from 'element-plus';
import { useRouter } from 'vue-router';
import { getApiErrorMessage } from '@/api/client';
import AppButton from '@/components/ui/AppButton.vue';
import { idBusinessV2OrdersApi } from '@/v2/api/orders';
import { useV2ActivationRefresh } from '@/v2/composables/useV2Query';
import V2PageState from '@/v2/components/V2PageState.vue';
import V2WorkbenchTabs from '@/v2/components/V2WorkbenchTabs.vue';
import type {
  ConsumeV2OrderResult,
  CreateV2OrderResult,
  V2OrderCandidate,
  V2OrderEntryCustomer,
  V2OrderEntryOptions,
  V2OrderMatchingResult
} from '@/v2/types/orders';
import { calculateOneMonthInclusiveDueAt } from '@/v2/utils/subscriptionPeriod';
import '@/v2/styles/order-entry.css';

const router = useRouter();
const formRef = ref<FormInstance>();
const optionsLoading = ref(true);
const optionsError = ref('');
const customerSearching = ref(false);
const matchingLoading = ref(false);
const matchingError = ref('');
const matchingResult = ref<V2OrderMatchingResult | null>(null);
const submitting = ref(false);
const consuming = ref(false);
const createdResult = ref<CreateV2OrderResult | null>(null);
const consumptionResult = ref<ConsumeV2OrderResult | null>(null);
const consumptionError = ref('');
const consumptionIdempotencyKey = ref('');
const entryOptions = ref<V2OrderEntryOptions>({
  customers: [],
  countries: [],
  settlementPlatforms: []
});
const form = reactive(createInitialForm());
let customerSearchTimer: ReturnType<typeof setTimeout> | undefined;
let optionsLoadSequence = 0;
let matchingTimer: ReturnType<typeof setTimeout> | undefined;
let matchingSequence = 0;
let resumeCandidateMatch = false;

const selectedCountry = computed(
  () => entryOptions.value.countries.find((country) => country.id === form.countryId) ?? null
);
const availableCategories = computed(() => selectedCountry.value?.children ?? []);
const selectedCategory = computed(
  () => availableCategories.value.find((category) => category.id === form.categoryId) ?? null
);
const availableServices = computed(() => selectedCategory.value?.children ?? []);
const selectedService = computed(
  () => availableServices.value.find((service) => service.id === form.serviceOptionId) ?? null
);
const selectedSettlementPlatform = computed(
  () =>
    entryOptions.value.settlementPlatforms.find(
      (platform) => platform.id === form.settlementPlatformOptionId
    ) ?? null
);
const candidateItems = computed<V2OrderCandidate[]>(() => matchingResult.value?.items ?? []);
const canMatch = computed(
  () => Boolean(form.serviceOptionId) && isPositiveDecimal(form.balanceAmount)
);
const canSubmit = computed(
  () =>
    Boolean(
      form.countryId &&
      form.categoryId &&
      form.serviceOptionId &&
      form.customerId &&
      form.accountId &&
      form.openedAt &&
      form.dueAt
    ) &&
    isNonNegativeDecimal(form.receivedAmount) &&
    isPositiveDecimal(form.balanceAmount) &&
    !submitting.value &&
    !consuming.value &&
    !hasPendingConsumption.value
);
const hasPendingConsumption = computed(() =>
  Boolean(createdResult.value && !consumptionResult.value)
);
const platformFeePreview = computed(() => {
  const receivedAmount = Number(form.receivedAmount);
  const platform = selectedSettlementPlatform.value;
  if (!platform || !Number.isFinite(receivedAmount) || receivedAmount < 0) return '0.0000';
  const fixedFee = Number(platform.fixedFee);
  const percentageFee = Number(platform.percentageFee);
  if (!Number.isFinite(fixedFee) || !Number.isFinite(percentageFee)) return '0.0000';
  return (fixedFee + (receivedAmount * percentageFee) / 100).toFixed(4);
});
const matchingEmptyMessage = computed(() => {
  const counts = matchingResult.value?.counts;
  if (!counts) return '';
  if (counts.activeInCountry === 0) return '当前国家没有启用的 ID';
  if (counts.normalStatus === 0) return '当前国家没有状态正常的 ID';
  if (counts.sufficientBalance === 0) return '正常 ID 的余额不足';
  return '符合条件的 ID 当前已被订单锁定';
});
const emptyConfigurationMessage = computed(() => {
  const missing: string[] = [];
  if (!entryOptions.value.countries.length) missing.push('国家与业务');
  if (!entryOptions.value.customers.length) missing.push('客户');
  return `暂无可用${missing.join('、')}资料`;
});

const rules: FormRules = {
  countryId: [{ required: true, message: '请选择国家', trigger: 'change' }],
  categoryId: [{ required: true, message: '请选择业务分类', trigger: 'change' }],
  serviceOptionId: [{ required: true, message: '请选择业务', trigger: 'change' }],
  customerId: [{ required: true, message: '请选择客户', trigger: 'change' }],
  accountId: [{ required: true, message: '请选择自动匹配的 ID', trigger: 'change' }],
  receivedAmount: [
    {
      validator: (_rule, value, callback) => {
        callback(
          isNonNegativeDecimal(value) ? undefined : new Error('请输入最多 4 位小数的非负金额')
        );
      },
      trigger: 'blur'
    }
  ],
  balanceAmount: [
    {
      validator: (_rule, value, callback) => {
        callback(isPositiveDecimal(value) ? undefined : new Error('请输入最多 4 位小数的正数'));
      },
      trigger: 'blur'
    }
  ],
  openedAt: [{ required: true, message: '请选择开通时间', trigger: 'change' }],
  dueAt: [
    {
      validator: (_rule, value, callback) => {
        if (!(value instanceof Date)) {
          callback(new Error('请选择到期时间'));
          return;
        }
        if (!(form.openedAt instanceof Date) || value.getTime() <= form.openedAt.getTime()) {
          callback(new Error('到期时间必须晚于开通时间'));
          return;
        }
        if (value.getTime() <= Date.now()) {
          callback(new Error('到期时间必须晚于当前时间'));
          return;
        }
        callback();
      },
      trigger: 'change'
    }
  ],
  platformOrderNo: [
    {
      validator: (_rule, value, callback) => {
        callback(
          value && !form.settlementPlatformOptionId
            ? new Error('填写平台订单号时必须选择结算平台')
            : undefined
        );
      },
      trigger: 'blur'
    }
  ]
};

watch(
  () => form.serviceOptionId,
  () => {
    const amount = selectedService.value?.businessAmount ?? '';
    form.balanceAmount = isPositiveDecimal(amount) ? amount : '';
  }
);

watch(
  () => [form.serviceOptionId, form.balanceAmount],
  () => scheduleCandidateMatch()
);

function createInitialForm() {
  const now = new Date();
  now.setSeconds(0, 0);
  return {
    countryId: '',
    categoryId: '',
    serviceOptionId: '',
    customerId: '',
    accountId: '',
    settlementPlatformOptionId: '',
    platformOrderNo: '',
    websiteAccount: '',
    receivedAmount: '',
    balanceAmount: '',
    openedAt: now,
    dueAt: calculateOneMonthInclusiveDueAt(now),
    remark: '',
    idempotencyKey: createIdempotencyKey()
  };
}

function handleOpenedAtChange(openedAt: Date | null) {
  if (openedAt) {
    form.dueAt = calculateOneMonthInclusiveDueAt(openedAt);
  }
}

async function loadEntryOptions(customerKeyword = '') {
  const requestSequence = ++optionsLoadSequence;
  optionsLoading.value = !entryOptions.value.countries.length;
  optionsError.value = '';
  try {
    const result = await idBusinessV2OrdersApi.getEntryOptions(customerKeyword || undefined);
    if (requestSequence !== optionsLoadSequence) return;
    const selectedCustomer = entryOptions.value.customers.find(
      (customer) => customer.id === form.customerId
    );
    entryOptions.value = {
      ...result,
      customers:
        selectedCustomer &&
        !result.customers.some((customer) => customer.id === selectedCustomer.id)
          ? [selectedCustomer, ...result.customers]
          : result.customers
    };
  } catch (error) {
    if (requestSequence !== optionsLoadSequence) return;
    optionsError.value = getApiErrorMessage(error);
  } finally {
    if (requestSequence === optionsLoadSequence) {
      optionsLoading.value = false;
      customerSearching.value = false;
    }
  }
}

function searchCustomers(keyword: string) {
  if (customerSearchTimer) clearTimeout(customerSearchTimer);
  customerSearching.value = true;
  customerSearchTimer = setTimeout(() => void loadEntryOptions(keyword.trim()), 300);
}

function handleCountryChange() {
  form.categoryId = '';
  form.serviceOptionId = '';
  clearCandidates();
}

function handleCategoryChange() {
  form.serviceOptionId = '';
  clearCandidates();
}

function handleSettlementPlatformChange() {
  if (!form.settlementPlatformOptionId) {
    form.platformOrderNo = '';
  }
}

function scheduleCandidateMatch() {
  if (matchingTimer) clearTimeout(matchingTimer);
  if (!canMatch.value) {
    clearCandidates();
    return;
  }
  matchingTimer = setTimeout(() => void loadCandidates(), 350);
}

async function loadCandidates() {
  if (!canMatch.value) return;
  const requestSequence = ++matchingSequence;
  matchingLoading.value = true;
  matchingError.value = '';
  form.accountId = '';
  try {
    const result = await idBusinessV2OrdersApi.findMatchingCandidates({
      serviceOptionId: form.serviceOptionId,
      balanceAmount: form.balanceAmount.trim(),
      limit: 50
    });
    if (requestSequence !== matchingSequence) return;
    matchingResult.value = result;
    form.accountId = result.selectedCandidateId ?? '';
  } catch (error) {
    if (requestSequence !== matchingSequence) return;
    matchingResult.value = null;
    matchingError.value = getApiErrorMessage(error);
  } finally {
    if (requestSequence === matchingSequence) matchingLoading.value = false;
  }
}

function clearCandidates() {
  matchingSequence += 1;
  matchingResult.value = null;
  matchingError.value = '';
  matchingLoading.value = false;
  form.accountId = '';
}

async function submitOrder() {
  if (!formRef.value || !(await formRef.value.validate().catch(() => false))) return;
  if (!form.openedAt || !form.dueAt) return;
  submitting.value = true;
  createdResult.value = null;
  consumptionError.value = '';
  consumptionResult.value = null;
  consumptionIdempotencyKey.value = '';
  try {
    const result = await idBusinessV2OrdersApi.create({
      customerId: form.customerId,
      serviceOptionId: form.serviceOptionId,
      accountId: form.accountId,
      settlementPlatformOptionId: form.settlementPlatformOptionId || null,
      platformOrderNo: form.platformOrderNo.trim() || null,
      websiteAccount: form.websiteAccount.trim() || null,
      receivedAmount: form.receivedAmount.trim(),
      balanceAmount: form.balanceAmount.trim(),
      openedAt: form.openedAt.toISOString(),
      dueAt: form.dueAt.toISOString(),
      lockScope: 'by_service',
      idempotencyKey: form.idempotencyKey,
      remark: form.remark.trim() || null
    });
    createdResult.value = result;
    consumptionIdempotencyKey.value = createConsumptionIdempotencyKey();
    await consumeCreatedOrder();
  } catch (error) {
    if (!createdResult.value) {
      ElMessage.error(getApiErrorMessage(error));
    }
  } finally {
    submitting.value = false;
    if (consumptionResult.value) {
      await nextTick();
      formRef.value?.clearValidate();
    }
  }
}

async function consumeCreatedOrder() {
  const createResult = createdResult.value;
  const order = createResult?.order;
  if (!createResult || !order || !consumptionIdempotencyKey.value) return;
  consuming.value = true;
  consumptionError.value = '';
  try {
    const result = await idBusinessV2OrdersApi.consumeBalance(order.id, {
      idempotencyKey: consumptionIdempotencyKey.value
    });
    consumptionResult.value = result;
    createdResult.value = {
      ...createResult,
      order: result.order
    };
    ElMessage.success(
      result.idempotentReplay
        ? '余额扣减请求已处理，已恢复原流水结果'
        : '余额已真实扣减，成本和利润已写入'
    );
    resetForm({ preserveResult: true });
  } catch (error) {
    consumptionError.value = getApiErrorMessage(error);
    ElMessage.error(`订单已创建，但余额扣减失败：${consumptionError.value}`);
  } finally {
    consuming.value = false;
  }
}

function retryConsumption() {
  void consumeCreatedOrder();
}

function resetForm(options: { preserveResult?: boolean } = {}) {
  Object.assign(form, createInitialForm());
  formRef.value?.clearValidate();
  if (!options.preserveResult) {
    createdResult.value = null;
    consumptionResult.value = null;
    consumptionError.value = '';
    consumptionIdempotencyKey.value = '';
  }
  clearCandidates();
  void nextTick(() => formRef.value?.clearValidate());
}

function customerLabel(customer: V2OrderEntryCustomer) {
  const detail = customer.wechat || customer.maskedPhone;
  return detail ? `${customer.name} / ${detail}` : customer.name;
}

function isNonNegativeDecimal(value: unknown) {
  return /^\d+(\.\d{1,4})?$/.test(String(value ?? '').trim());
}

function isPositiveDecimal(value: unknown) {
  const normalized = String(value ?? '').trim();
  return isNonNegativeDecimal(normalized) && Number(normalized) > 0;
}

function formatDecimal(value: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return value;
  return amount.toLocaleString('zh-CN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4
  });
}

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `order-${crypto.randomUUID()}`;
  }
  return `order-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function createConsumptionIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `consume-${crypto.randomUUID()}`;
  }
  return `consume-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function stopDeferredTasks() {
  optionsLoadSequence += 1;
  if (customerSearchTimer) {
    clearTimeout(customerSearchTimer);
    customerSearchTimer = undefined;
  }
  if (matchingTimer) {
    clearTimeout(matchingTimer);
    matchingTimer = undefined;
    resumeCandidateMatch = true;
  }
  if (matchingLoading.value) {
    resumeCandidateMatch = true;
    matchingSequence += 1;
    matchingLoading.value = false;
  }
  customerSearching.value = false;
}

onActivated(() => {
  if (resumeCandidateMatch && canMatch.value) {
    resumeCandidateMatch = false;
    scheduleCandidateMatch();
  }
});
onDeactivated(stopDeferredTasks);

const { isInitialLoading } = useV2ActivationRefresh({
  scope: 'order-entry-options',
  tier: 'reference',
  load: async () => {
    await loadEntryOptions();
    if (optionsError.value) throw new Error(optionsError.value);
  }
});
</script>
