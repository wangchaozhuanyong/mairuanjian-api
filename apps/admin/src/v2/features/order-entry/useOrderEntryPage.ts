import { computed, nextTick, onActivated, onDeactivated, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import type { FormInstance, FormRules } from 'element-plus';
import { useRouter } from 'vue-router';
import { getApiErrorMessage } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { useV2ModuleRefresh } from '@/v2/composables/useV2Query';
import { calculateOneMonthInclusiveDueAt } from '@/v2/utils/subscriptionPeriod';
import { idBusinessV2OrdersApi } from './api';
import type {
  ConsumeV2OrderResult,
  CreateV2OrderResult,
  V2OrderCandidate,
  V2OrderEntryCustomer,
  V2OrderEntryOptions,
  V2OrderMatchingResult
} from './contracts';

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

function isNonNegativeDecimal(value: unknown) {
  return /^\d+(\.\d{1,4})?$/.test(String(value ?? '').trim());
}

function isPositiveDecimal(value: unknown) {
  const normalized = String(value ?? '').trim();
  return isNonNegativeDecimal(normalized) && Number(normalized) > 0;
}

export function useOrderEntryPage() {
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
  const hasPendingConsumption = computed(() =>
    Boolean(createdResult.value && !consumptionResult.value)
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

  function formatDecimal(value: string) {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return value;
    return amount.toLocaleString('zh-CN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 4
    });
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

  return {
    router,
    formRef,
    optionsLoading,
    optionsError,
    optionsResolved,
    customerSearching,
    matchingLoading,
    matchingError,
    matchingResult,
    submitting,
    consuming,
    createdResult,
    consumptionResult,
    consumptionError,
    entryOptions,
    form,
    selectedCountry,
    availableCategories,
    availableServices,
    selectedService,
    selectedSettlementPlatform,
    candidateItems,
    selectedCandidate,
    missingOptionsConfiguration,
    missingCustomersConfiguration,
    canManageOptions,
    canViewCustomers,
    canMatch,
    canSubmit,
    hasPendingConsumption,
    platformFeePreview,
    estimatedProfitPreview,
    matchingEmptyMessage,
    emptyConfigurationMessage,
    rules,
    isInitialLoading,
    handleOpenedAtChange,
    loadEntryOptions,
    searchCustomers,
    handleCountryChange,
    handleCategoryChange,
    handleSettlementPlatformChange,
    loadCandidates,
    submitOrder,
    retryConsumption,
    resetForm,
    customerLabel,
    formatDecimal
  };
}
