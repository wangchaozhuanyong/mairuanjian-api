import { computed, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import type { FormInstance, FormRules } from 'element-plus';
import { getApiErrorMessage } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { useV2ModuleRefresh } from '@/v2/composables/useV2Query';
import { idBusinessV2CustomersApi } from './api';
import type {
  CreateV2CustomerInput,
  V2Customer,
  V2OptionSelector,
  V2RecordStatus
} from './contracts';

interface CustomerFormState {
  name: string;
  phone: string;
  clearPhone: boolean;
  wechat: string;
  sourceOptionId: string;
  tagOptionIds: string[];
  serviceOptionIds: string[];
  active: boolean;
  remark: string;
}

function emptyForm(): CustomerFormState {
  return {
    name: '',
    phone: '',
    clearPhone: false,
    wechat: '',
    sourceOptionId: '',
    tagOptionIds: [],
    serviceOptionIds: [],
    active: true,
    remark: ''
  };
}

export function useCustomersPage() {
  const authStore = useAuthStore();
  const items = ref<V2Customer[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const listError = ref('');
  const sourceOptions = ref<V2OptionSelector[]>([]);
  const tagOptions = ref<V2OptionSelector[]>([]);
  const serviceOptions = ref<V2OptionSelector[]>([]);
  const drawerVisible = ref(false);
  const saving = ref(false);
  const editingItem = ref<V2Customer | null>(null);
  const deletingItem = ref<V2Customer | null>(null);
  const deleteDialogVisible = ref(false);
  const deleting = ref(false);
  const revealTarget = ref<V2Customer | null>(null);
  const revealDialogVisible = ref(false);
  const revealing = ref(false);
  const formRef = ref<FormInstance>();
  let loadSequence = 0;

  const query = reactive({
    page: 1,
    pageSize: 20,
    keyword: '',
    sourceOptionId: '',
    tagOptionId: '',
    recordStatus: '' as V2RecordStatus | '',
    sortBy: 'updatedAt' as 'name' | 'wechat' | 'recordStatus' | 'createdAt' | 'updatedAt',
    sortOrder: 'desc' as 'asc' | 'desc'
  });

  const form = reactive<CustomerFormState>(emptyForm());
  const revealForm = reactive({
    reason: '',
    approvalId: '',
    phone: ''
  });

  const canCreate = computed(() => hasUserPermission(authStore.user, 'customer.create'));
  const canUpdate = computed(() => hasUserPermission(authStore.user, 'customer.update'));
  const canDelete = computed(() => hasUserPermission(authStore.user, 'customer.delete'));
  const canRevealPhone = computed(() => hasUserPermission(authStore.user, 'customer.view_phone'));

  const formRules: FormRules<CustomerFormState> = {
    name: [{ required: true, message: '请输入客户名称', trigger: 'blur' }]
  };

  async function loadInitialData() {
    const requestSequence = ++loadSequence;
    loading.value = true;
    listError.value = '';
    try {
      const result = await idBusinessV2CustomersApi.bootstrap({
        ...query,
        keyword: query.keyword.trim() || undefined,
        sourceOptionId: query.sourceOptionId || undefined,
        tagOptionId: query.tagOptionId || undefined,
        recordStatus: query.recordStatus || undefined
      });
      if (requestSequence !== loadSequence) return;
      items.value = result.list.items;
      total.value = result.list.total;
      sourceOptions.value = result.options.sources;
      tagOptions.value = result.options.tags;
      serviceOptions.value = result.options.services;
    } catch (error) {
      if (requestSequence !== loadSequence) return;
      listError.value = getApiErrorMessage(error);
    } finally {
      if (requestSequence === loadSequence) loading.value = false;
    }
    if (listError.value) throw new Error(listError.value);
  }

  async function loadCustomers() {
    const requestSequence = ++loadSequence;
    loading.value = true;
    listError.value = '';
    try {
      const result = await idBusinessV2CustomersApi.list({
        ...query,
        keyword: query.keyword.trim() || undefined,
        sourceOptionId: query.sourceOptionId || undefined,
        tagOptionId: query.tagOptionId || undefined,
        recordStatus: query.recordStatus || undefined
      });
      if (requestSequence !== loadSequence) return;
      items.value = result.items;
      total.value = result.total;
    } catch (error) {
      if (requestSequence !== loadSequence) return;
      listError.value = getApiErrorMessage(error);
    } finally {
      if (requestSequence === loadSequence) loading.value = false;
    }
  }

  function handleSearch() {
    query.page = 1;
    void loadCustomers();
  }

  function handleFilterChange() {
    query.page = 1;
    void loadCustomers();
  }

  function handlePageSizeChange() {
    query.page = 1;
    void loadCustomers();
  }

  function optionNames(options: Array<{ name: string }>) {
    return options.map((option) => option.name).join('、');
  }

  function handleSortChange(sort: { prop?: string; order?: 'ascending' | 'descending' | null }) {
    const supported = ['name', 'wechat', 'recordStatus', 'createdAt', 'updatedAt'] as const;
    query.sortBy =
      sort.prop && supported.includes(sort.prop as (typeof supported)[number])
        ? (sort.prop as typeof query.sortBy)
        : 'updatedAt';
    query.sortOrder = sort.order === 'descending' ? 'desc' : 'asc';
    query.page = 1;
    void loadCustomers();
  }

  function openCreate() {
    editingItem.value = null;
    Object.assign(form, emptyForm());
    drawerVisible.value = true;
  }

  function openEdit(item: V2Customer) {
    editingItem.value = item;
    Object.assign(form, {
      name: item.name,
      phone: '',
      clearPhone: false,
      wechat: item.wechat ?? '',
      sourceOptionId: item.sourceOptionId ?? '',
      tagOptionIds: [...item.tagOptionIds],
      serviceOptionIds: [...item.serviceOptionIds],
      active: item.recordStatus === 'active',
      remark: item.remark ?? ''
    });
    drawerVisible.value = true;
  }

  async function submitForm() {
    const valid = await formRef.value?.validate().catch(() => false);
    if (!valid) return;

    const payload: CreateV2CustomerInput = {
      name: form.name.trim(),
      wechat: form.wechat.trim() || null,
      sourceOptionId: form.sourceOptionId || null,
      tagOptionIds: form.tagOptionIds,
      serviceOptionIds: form.serviceOptionIds,
      recordStatus: form.active ? 'active' : 'disabled',
      remark: form.remark.trim() || null
    };
    if (!editingItem.value || form.phone.trim()) {
      payload.phone = form.phone.trim() || null;
    } else if (form.clearPhone) {
      payload.phone = null;
    }

    saving.value = true;
    try {
      if (editingItem.value) {
        await idBusinessV2CustomersApi.update(editingItem.value.id, payload);
        ElMessage.success('客户资料已更新');
      } else {
        await idBusinessV2CustomersApi.create(payload);
        ElMessage.success('客户资料已新增');
      }
      drawerVisible.value = false;
      await loadCustomers();
    } catch (error) {
      ElMessage.error(getApiErrorMessage(error));
    } finally {
      saving.value = false;
    }
  }

  async function toggleStatus(item: V2Customer) {
    try {
      await idBusinessV2CustomersApi.update(item.id, {
        recordStatus: item.recordStatus === 'active' ? 'disabled' : 'active'
      });
      ElMessage.success(item.recordStatus === 'active' ? '客户已停用' : '客户已启用');
      await loadCustomers();
    } catch (error) {
      ElMessage.error(getApiErrorMessage(error));
    }
  }

  function openRevealPhone(item: V2Customer) {
    revealTarget.value = item;
    Object.assign(revealForm, {
      reason: '',
      approvalId: '',
      phone: ''
    });
    revealDialogVisible.value = true;
  }

  async function revealPhone() {
    if (!revealTarget.value || !revealForm.reason.trim()) return;
    revealing.value = true;
    try {
      const result = await idBusinessV2CustomersApi.revealPhone(revealTarget.value.id, {
        reason: revealForm.reason.trim(),
        approvalId: revealForm.approvalId.trim() || null
      });
      revealForm.phone = result.phone;
    } catch (error) {
      ElMessage.error(getApiErrorMessage(error));
    } finally {
      revealing.value = false;
    }
  }

  function openDelete(item: V2Customer) {
    deletingItem.value = item;
    deleteDialogVisible.value = true;
  }

  async function confirmDelete() {
    if (!deletingItem.value) return;
    deleting.value = true;
    try {
      await idBusinessV2CustomersApi.remove(deletingItem.value.id);
      ElMessage.success('客户资料已删除');
      deleteDialogVisible.value = false;
      deletingItem.value = null;
      await loadCustomers();
    } catch (error) {
      ElMessage.error(getApiErrorMessage(error));
    } finally {
      deleting.value = false;
    }
  }

  function selectorLabel(option: V2OptionSelector) {
    return [option.country?.name, option.parent?.name, option.name].filter(Boolean).join(' / ');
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

  const { hasLoadedOnce, isInitialLoading } = useV2ModuleRefresh({
    moduleKey: 'customers',
    scope: 'customers',
    load: loadInitialData
  });

  return {
    items,
    total,
    loading,
    listError,
    sourceOptions,
    tagOptions,
    serviceOptions,
    drawerVisible,
    saving,
    editingItem,
    deletingItem,
    deleteDialogVisible,
    deleting,
    revealTarget,
    revealDialogVisible,
    revealing,
    formRef,
    query,
    form,
    revealForm,
    canCreate,
    canUpdate,
    canDelete,
    canRevealPhone,
    formRules,
    hasLoadedOnce,
    isInitialLoading,
    loadCustomers,
    handleSearch,
    handleFilterChange,
    handlePageSizeChange,
    optionNames,
    handleSortChange,
    openCreate,
    openEdit,
    submitForm,
    toggleStatus,
    openRevealPhone,
    revealPhone,
    openDelete,
    confirmDelete,
    selectorLabel,
    formatDate
  };
}
