import { computed, reactive, ref, type Component } from 'vue';
import {
  Box,
  CircleCheck,
  CreditCard,
  Files,
  Location,
  PriceTag,
  Tickets,
  User,
  Wallet
} from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import { getApiErrorMessage } from '@/api/client';
import { useV2ModuleRefresh } from '@/v2/composables/useV2Query';
import { idBusinessV2OptionsApi } from './api';
import type {
  CreateV2OptionInput,
  V2Option,
  V2OptionSelector,
  V2OptionStatus,
  V2OptionType,
  V2OptionTypeDefinition
} from './contracts';

export function useOptionsPage() {
  interface OptionFormState {
    type: V2OptionType;
    name: string;
    parentId: string;
    countryOptionId: string;
    businessAmount: number;
    currencyCode: string;
    fixedFee: number;
    percentageFee: number;
    sortOrder: number;
    active: boolean;
    remark: string;
  }

  const typeDefinitions = ref<V2OptionTypeDefinition[]>([]);
  const optionTypeIcons: Record<V2OptionType, Component> = {
    id_status: CircleCheck,
    customer_source: User,
    customer_tag: PriceTag,
    country: Location,
    business_category: Files,
    service: Tickets,
    id_supplier: Box,
    topup_supplier: Wallet,
    settlement_platform: CreditCard
  };
  const selectedType = ref<V2OptionType>('id_status');
  const renderedType = ref<V2OptionType>('id_status');
  const items = ref<V2Option[]>([]);
  const total = ref(0);
  const typesLoading = ref(true);
  const loading = ref(false);
  const typesError = ref('');
  const listError = ref('');
  const drawerVisible = ref(false);
  const saving = ref(false);
  const editingItem = ref<V2Option | null>(null);
  const parentOptions = ref<V2OptionSelector[]>([]);
  const parentOptionsLoading = ref(false);
  const countryOptions = ref<V2OptionSelector[]>([]);
  const countryOptionsLoading = ref(false);
  const deleteDialogVisible = ref(false);
  const deleting = ref(false);
  const deletingItem = ref<V2Option | null>(null);
  let loadSequence = 0;

  const query = reactive({
    page: 1,
    pageSize: 20,
    keyword: '',
    status: '' as V2OptionStatus | '',
    sortBy: 'sortOrder' as 'name' | 'sortOrder' | 'status' | 'createdAt' | 'updatedAt',
    sortOrder: 'asc' as 'asc' | 'desc'
  });
  const renderedQuery = ref(snapshotQuery());
  const listResolved = ref(false);

  const form = reactive<OptionFormState>(createEmptyForm());
  const currencyOptions = [
    'USD',
    'CNY',
    'JPY',
    'HKD',
    'SGD',
    'MYR',
    'EUR',
    'GBP',
    'CAD',
    'AUD',
    'KRW',
    'TWD',
    'THB'
  ] as const;

  const activeTypeDefinition = computed(() =>
    typeDefinitions.value.find((item) => item.type === renderedType.value)
  );
  const selectedTypeDefinition = computed(() =>
    typeDefinitions.value.find((item) => item.type === selectedType.value)
  );
  const formTypeDefinition = computed(() =>
    typeDefinitions.value.find((item) => item.type === form.type)
  );
  const parentTypeLabel = computed(
    () =>
      typeDefinitions.value.find((item) => item.type === formTypeDefinition.value?.parentType)
        ?.label ?? '上级选项'
  );
  const selectedServiceCurrency = computed(
    () =>
      countryOptions.value.find((option) => option.id === form.countryOptionId)?.currencyCode ??
      '选择国家后自动带入'
  );
  const submitDisabled = computed(
    () =>
      !form.name.trim() ||
      Boolean(formTypeDefinition.value?.parentType && !form.parentId) ||
      Boolean(formTypeDefinition.value?.requiresCountry && !form.countryOptionId) ||
      Boolean(
        formTypeDefinition.value?.supportsCurrency && !/^[A-Z]{3}$/.test(form.currencyCode)
      ) ||
      Boolean(formTypeDefinition.value?.supportsBusinessAmount && form.businessAmount <= 0) ||
      parentOptionsLoading.value ||
      countryOptionsLoading.value
  );

  function createEmptyForm(): OptionFormState {
    return {
      type: selectedType.value,
      name: '',
      parentId: '',
      countryOptionId: '',
      businessAmount: 0,
      currencyCode: '',
      fixedFee: 0,
      percentageFee: 0,
      sortOrder: 0,
      active: true,
      remark: ''
    };
  }

  async function loadInitialData() {
    typesLoading.value = !typeDefinitions.value.length;
    typesError.value = '';
    const requestSequence = ++loadSequence;
    loading.value = true;
    listError.value = '';

    try {
      const result = await idBusinessV2OptionsApi.bootstrap({
        page: query.page,
        pageSize: query.pageSize,
        keyword: query.keyword.trim() || undefined,
        type: selectedType.value,
        status: query.status,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder
      });
      if (requestSequence !== loadSequence) return;
      typeDefinitions.value = result.types.items;
      if (!result.types.items.some((item) => item.type === selectedType.value)) {
        selectedType.value = result.types.items[0]?.type ?? 'id_status';
        await loadOptions();
      } else {
        items.value = result.list.items;
        total.value = result.list.total;
        renderedType.value = selectedType.value;
        renderedQuery.value = snapshotQuery();
        listResolved.value = true;
      }
    } catch (error) {
      typesError.value = getApiErrorMessage(error);
      listError.value = typesError.value;
    } finally {
      typesLoading.value = false;
      if (requestSequence === loadSequence) loading.value = false;
    }
    if (typesError.value || listError.value) {
      throw new Error(typesError.value || listError.value);
    }
  }

  async function loadOptions(force = false) {
    const requestSequence = ++loadSequence;
    const requestedType = selectedType.value;
    const requestedQuery = snapshotQuery();
    loading.value = true;
    listError.value = '';

    try {
      const result = await idBusinessV2OptionsApi.list(
        {
          page: requestedQuery.page,
          pageSize: requestedQuery.pageSize,
          keyword: requestedQuery.keyword.trim() || undefined,
          type: requestedType,
          status: requestedQuery.status,
          sortBy: requestedQuery.sortBy,
          sortOrder: requestedQuery.sortOrder
        },
        { force }
      );

      if (requestSequence !== loadSequence) return;
      items.value = result.items;
      total.value = result.total;
      renderedType.value = requestedType;
      renderedQuery.value = requestedQuery;
      listResolved.value = true;
    } catch (error) {
      if (requestSequence !== loadSequence) return;
      listError.value = getApiErrorMessage(error);
      selectedType.value = renderedType.value;
      Object.assign(query, renderedQuery.value);
    } finally {
      if (requestSequence === loadSequence) {
        loading.value = false;
      }
    }
  }

  function handleTypeChange(value: string | number | boolean | undefined) {
    if (typeof value !== 'string') return;
    selectedType.value = value as V2OptionType;
    query.page = 1;
    query.keyword = '';
    query.status = '';
    query.sortBy = 'sortOrder';
    query.sortOrder = 'asc';
    void loadOptions();
  }

  function handleSearch() {
    query.page = 1;
    void loadOptions();
  }

  function handleFilterChange() {
    query.page = 1;
    void loadOptions();
  }

  function handlePageSizeChange() {
    query.page = 1;
    void loadOptions();
  }

  function handlePageChange() {
    void loadOptions();
  }

  function handleRefresh() {
    void loadOptions(true);
  }

  function handleRetry() {
    void loadOptions(true);
  }

  function handleSortChange(sort: { prop?: string; order?: 'ascending' | 'descending' | null }) {
    const supported = ['name', 'sortOrder', 'status', 'createdAt', 'updatedAt'] as const;
    if (!sort.prop || !supported.includes(sort.prop as (typeof supported)[number])) {
      query.sortBy = 'sortOrder';
      query.sortOrder = 'asc';
    } else {
      query.sortBy = sort.prop as typeof query.sortBy;
      query.sortOrder = sort.order === 'descending' ? 'desc' : 'asc';
    }
    query.page = 1;
    void loadOptions();
  }

  async function openCreate() {
    editingItem.value = null;
    Object.assign(form, createEmptyForm(), { type: selectedType.value });
    drawerVisible.value = true;
    await loadRelatedOptions();
  }

  async function openEdit(item: V2Option) {
    if (item.isSystem) return;
    editingItem.value = item;
    Object.assign(form, {
      type: item.type,
      name: item.name,
      parentId: item.parentId ?? '',
      countryOptionId: item.countryOptionId ?? '',
      businessAmount: Number(item.businessAmount ?? 0),
      currencyCode: item.currencyCode ?? '',
      fixedFee: Number(item.fixedFee),
      percentageFee: Number(item.percentageFee),
      sortOrder: item.sortOrder,
      active: item.status === 'active',
      remark: item.remark ?? ''
    });
    drawerVisible.value = true;
    await loadRelatedOptions();
  }

  async function handleFormTypeChange(value: string | number | boolean | undefined) {
    if (typeof value !== 'string') return;
    form.type = value as V2OptionType;
    form.parentId = '';
    form.countryOptionId = '';
    form.businessAmount = 0;
    form.currencyCode = '';
    form.fixedFee = 0;
    form.percentageFee = 0;
    await loadRelatedOptions();
  }

  async function loadRelatedOptions() {
    await Promise.all([loadParentOptions(), loadCountryOptions()]);
  }

  async function loadParentOptions() {
    parentOptions.value = [];
    const parentType = formTypeDefinition.value?.parentType;
    if (!parentType) return;

    parentOptionsLoading.value = true;
    try {
      const result = await idBusinessV2OptionsApi.listSelectors(parentType);
      parentOptions.value = result.items;
    } catch (error) {
      ElMessage.error(getApiErrorMessage(error));
    } finally {
      parentOptionsLoading.value = false;
    }
  }

  async function loadCountryOptions() {
    countryOptions.value = [];
    if (!formTypeDefinition.value?.requiresCountry) return;

    countryOptionsLoading.value = true;
    try {
      const result = await idBusinessV2OptionsApi.listSelectors('country');
      countryOptions.value = result.items;
    } catch (error) {
      ElMessage.error(getApiErrorMessage(error));
    } finally {
      countryOptionsLoading.value = false;
    }
  }

  async function submitForm() {
    if (submitDisabled.value) return;

    const payload = {
      name: form.name.trim(),
      parentId: formTypeDefinition.value?.parentType ? form.parentId : null,
      countryOptionId: formTypeDefinition.value?.requiresCountry ? form.countryOptionId : null,
      businessAmount: formTypeDefinition.value?.supportsBusinessAmount ? form.businessAmount : null,
      currencyCode: formTypeDefinition.value?.supportsCurrency
        ? form.currencyCode.trim().toUpperCase()
        : null,
      fixedFee: formTypeDefinition.value?.supportsFees ? form.fixedFee : 0,
      percentageFee: formTypeDefinition.value?.supportsFees ? form.percentageFee : 0,
      sortOrder: form.sortOrder,
      status: form.active ? ('active' as const) : ('disabled' as const),
      remark: form.remark.trim() || null
    };

    saving.value = true;
    try {
      if (editingItem.value) {
        await idBusinessV2OptionsApi.update(editingItem.value.id, payload);
        ElMessage.success('选项已更新');
      } else {
        await idBusinessV2OptionsApi.create({
          ...payload,
          type: form.type
        } satisfies CreateV2OptionInput);
        ElMessage.success('选项已新增');
      }
      drawerVisible.value = false;
      await loadOptions();
    } catch (error) {
      ElMessage.error(getApiErrorMessage(error));
    } finally {
      saving.value = false;
    }
  }

  function openDelete(item: V2Option) {
    if (item.isSystem || item.childCount > 0) return;
    deletingItem.value = item;
    deleteDialogVisible.value = true;
  }

  async function confirmDelete() {
    if (!deletingItem.value) return;

    deleting.value = true;
    try {
      await idBusinessV2OptionsApi.remove(deletingItem.value.id);
      ElMessage.success('选项已删除');
      deleteDialogVisible.value = false;
      deletingItem.value = null;
      if (items.value.length === 1 && query.page > 1) {
        query.page -= 1;
      }
      await loadOptions();
    } catch (error) {
      ElMessage.error(getApiErrorMessage(error));
    } finally {
      deleting.value = false;
    }
  }

  function getSelectorLabel(option: V2OptionSelector) {
    return option.parent?.name ? `${option.parent.name} / ${option.name}` : option.name;
  }

  function getDeleteTitle(item: V2Option) {
    if (item.isSystem) return '系统固定选项不能删除';
    if (item.childCount > 0) return '请先处理下级选项';
    return '删除选项';
  }

  function formatDecimal(value: string) {
    const number = Number(value);
    return Number.isFinite(number)
      ? number.toLocaleString('zh-CN', { maximumFractionDigits: 4 })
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

  function snapshotQuery() {
    return {
      page: query.page,
      pageSize: query.pageSize,
      keyword: query.keyword,
      status: query.status,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder
    };
  }

  const { isInitialLoading } = useV2ModuleRefresh({
    moduleKey: 'options',
    scope: 'options',
    load: loadInitialData
  });

  return {
    typeDefinitions,
    optionTypeIcons,
    selectedType,
    renderedType,
    items,
    total,
    typesLoading,
    loading,
    typesError,
    listError,
    drawerVisible,
    saving,
    editingItem,
    parentOptions,
    parentOptionsLoading,
    countryOptions,
    countryOptionsLoading,
    deleteDialogVisible,
    deleting,
    deletingItem,
    query,
    listResolved,
    form,
    currencyOptions,
    activeTypeDefinition,
    selectedTypeDefinition,
    formTypeDefinition,
    parentTypeLabel,
    selectedServiceCurrency,
    submitDisabled,
    isInitialLoading,
    loadInitialData,
    handleTypeChange,
    handleSearch,
    handleFilterChange,
    handlePageSizeChange,
    handlePageChange,
    handleRefresh,
    handleRetry,
    handleSortChange,
    openCreate,
    openEdit,
    handleFormTypeChange,
    submitForm,
    openDelete,
    confirmDelete,
    getSelectorLabel,
    getDeleteTitle,
    formatDecimal,
    formatDate
  };
}
