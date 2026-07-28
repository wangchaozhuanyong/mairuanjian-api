<template>
  <section class="v2-order-entry-page">
    <V2AsyncRegion
      :loading="optionsLoading || isInitialLoading"
      :resolved="optionsResolved"
      :error="optionsError"
      loading-title="正在加载订单录入资料"
      refreshing-title="正在更新订单录入资料"
      error-title="订单录入资料加载失败"
      @retry="loadEntryOptions()"
    >
      <el-alert
        v-if="missingOptionsConfiguration || missingCustomersConfiguration"
        class="v2-order-entry-prerequisite-alert"
        type="warning"
        :title="emptyConfigurationMessage"
        show-icon
        :closable="false"
      >
        <div class="v2-order-entry-prerequisite-actions">
          <span>请先补全缺失资料，再继续创建订单。</span>
          <div>
            <AppButton
              v-if="missingOptionsConfiguration && canManageOptions"
              variant="ghost"
              @click="router.push('/v2/options')"
            >
              前往选项设置
            </AppButton>
            <AppButton
              v-if="missingCustomersConfiguration && canViewCustomers"
              variant="ghost"
              @click="router.push('/v2/customers')"
            >
              前往客户管理
            </AppButton>
          </div>
        </div>
      </el-alert>

      <section class="v2-order-entry-workspace">
        <el-form
          ref="formRef"
          class="v2-order-entry-form"
          :model="form"
          :rules="rules"
          label-position="top"
          status-icon
        >
          <V2SectionHeading
            class="v2-order-entry-section-header"
            title="订单资料"
            help="订单号由系统自动生成，提交前无需手工填写。"
          />

          <div class="v2-order-entry-grid">
            <V2SectionHeading
              as="div"
              level="h3"
              class="v2-order-entry-group-title"
              :step="1"
              compact
              title="业务与对象"
              help="先选择业务，系统会按国家、状态和余额自动匹配可用 ID。"
            />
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

            <V2SectionHeading
              as="div"
              level="h3"
              class="v2-order-entry-group-title"
              :step="2"
              compact
              title="客户与结算"
              help="补充客户账号、收款平台与本次实收金额。"
            />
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

            <V2SectionHeading
              as="div"
              level="h3"
              class="v2-order-entry-group-title"
              :step="3"
              compact
              title="周期与备注"
              help="核对开通周期后再提交，创建成功会返回账务回执。"
            />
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
          <V2SectionHeading
            class="v2-order-entry-section-header"
            title="实时核算"
            help="根据当前订单内容自动匹配可用 ID，并预览余额、成本、手续费与利润。"
          />

          <dl class="v2-order-entry-live-summary">
            <div>
              <dt>匹配 Apple ID</dt>
              <dd>{{ selectedCandidate?.appleIdMasked || '等待匹配' }}</dd>
            </div>
            <div>
              <dt>国家 / 地区</dt>
              <dd>{{ selectedCountry?.name || '-' }}</dd>
            </div>
            <div>
              <dt>账号余额（可用）</dt>
              <dd>{{ formatDecimal(selectedCandidate?.currentBalance ?? '0') }}</dd>
            </div>
            <div class="is-divider">
              <dt>预计消耗成本</dt>
              <dd>¥{{ formatDecimal(selectedCandidate?.balanceCostAmount ?? '0') }}</dd>
            </div>
            <div>
              <dt>平台手续费</dt>
              <dd>¥{{ platformFeePreview }}</dd>
            </div>
            <div class="is-profit">
              <dt>预计利润</dt>
              <dd>¥{{ estimatedProfitPreview }}</dd>
            </div>
          </dl>

          <V2AsyncRegion
            variant="section"
            :loading="matchingLoading"
            :resolved="!canMatch || Boolean(matchingResult)"
            :empty="!canMatch || (Boolean(matchingResult) && !candidateItems.length)"
            :error="matchingError"
            loading-title="正在匹配可用 ID"
            refreshing-title="正在更新匹配结果"
            :empty-title="canMatch ? '没有可用 ID' : '等待业务和消耗余额'"
            :empty-message="canMatch ? matchingEmptyMessage : '请选择业务并填写有效的消耗余额。'"
            error-title="自动匹配失败"
            @retry="loadCandidates"
          >
            <template v-if="matchingResult">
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
          </V2AsyncRegion>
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
    </V2AsyncRegion>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, reactive, ref, watch } from 'vue';
import { CircleCheck } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import type { FormInstance, FormRules } from 'element-plus';
import { useRouter } from 'vue-router';
import { getApiErrorMessage } from '@/api/client';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { idBusinessV2OrdersApi } from '@/v2/api/orders';
import { useV2ModuleRefresh } from '@/v2/composables/useV2Query';
import V2AsyncRegion from '@/v2/components/V2AsyncRegion.vue';
import V2SectionHeading from '@/v2/components/V2SectionHeading.vue';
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
const authStore = useAuthStore();
const formRef = ref<FormInstance>();
const optionsLoading = ref(true);
const optionsError = ref('');
const optionsResolved = ref(false);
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
const selectedCandidate = computed(
  () => candidateItems.value.find((candidate) => candidate.id === form.accountId) ?? null
);
const missingOptionsConfiguration = computed(() => !entryOptions.value.countries.length);
const missingCustomersConfiguration = computed(() => !entryOptions.value.customers.length);
const canManageOptions = computed(() =>
  hasUserPermission(authStore.user, 'data.dictionary.manage')
);
const canViewCustomers = computed(
  () =>
    hasUserPermission(authStore.user, 'customer.view') ||
    hasUserPermission(authStore.user, 'customer.create')
);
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
const estimatedProfitPreview = computed(() => {
  const receivedAmount = Number(form.receivedAmount);
  const platformFee = Number(platformFeePreview.value);
  const balanceCost = Number(selectedCandidate.value?.balanceCostAmount ?? 0);
  if (
    !Number.isFinite(receivedAmount) ||
    !Number.isFinite(platformFee) ||
    !Number.isFinite(balanceCost)
  ) {
    return '0.00';
  }
  return (receivedAmount - platformFee - balanceCost).toFixed(2);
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
  if (missingOptionsConfiguration.value) missing.push('国家与业务');
  if (missingCustomersConfiguration.value) missing.push('客户');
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
    optionsResolved.value = true;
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

const { isInitialLoading } = useV2ModuleRefresh({
  moduleKey: 'order-entry',
  scope: 'order-entry-options',
  load: async () => {
    await loadEntryOptions();
    if (optionsError.value) throw new Error(optionsError.value);
  }
});
</script>
