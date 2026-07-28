<template>
  <section class="v2-records-page">
    <section class="v2-records-toolbar" aria-label="客户筛选">
      <el-input
        v-model="query.keyword"
        clearable
        placeholder="客户名称、手机号、微信"
        aria-label="搜索客户"
        @keyup.enter="handleSearch"
        @clear="handleSearch"
      />
      <el-select
        v-model="query.sourceOptionId"
        clearable
        placeholder="全部来源"
        aria-label="筛选客户来源"
        @change="handleFilterChange"
      >
        <el-option
          v-for="option in sourceOptions"
          :key="option.id"
          :label="option.name"
          :value="option.id"
        />
      </el-select>
      <V2FilterDisclosure>
        <el-select
          v-model="query.tagOptionId"
          clearable
          placeholder="全部标签"
          aria-label="筛选客户标签"
          @change="handleFilterChange"
        >
          <el-option
            v-for="option in tagOptions"
            :key="option.id"
            :label="option.name"
            :value="option.id"
          />
        </el-select>
        <el-select
          v-model="query.recordStatus"
          clearable
          placeholder="全部状态"
          aria-label="筛选资料状态"
          @change="handleFilterChange"
        >
          <el-option label="启用" value="active" />
          <el-option label="停用" value="disabled" />
        </el-select>
      </V2FilterDisclosure>
      <div class="v2-records-toolbar__actions">
        <AppButton icon-only title="搜索" @click="handleSearch">
          <el-icon><Search /></el-icon>
        </AppButton>
        <AppButton icon-only title="刷新" :loading="loading" @click="loadCustomers">
          <el-icon><Refresh /></el-icon>
        </AppButton>
        <AppButton v-if="canCreate" variant="primary" @click="openCreate">
          <el-icon><Plus /></el-icon>
          新增客户
        </AppButton>
      </div>
    </section>

    <V2AsyncRegion
      :loading="loading || isInitialLoading"
      :resolved="hasLoadedOnce"
      :error="listError"
      loading-title="正在加载客户资料"
      refreshing-title="正在更新客户资料"
      error-title="客户资料加载失败"
      @retry="loadCustomers"
    >
      <section class="v2-records-list">
        <el-table
          :aria-busy="loading"
          class="v2-records-table"
          :data="items"
          row-key="id"
          @sort-change="handleSortChange"
        >
          <template #empty>
            <div class="v2-records-empty">
              <strong>暂无客户资料</strong>
              <span>当前筛选条件下没有数据</span>
              <AppButton v-if="canCreate" variant="primary" @click="openCreate">新增客户</AppButton>
            </div>
          </template>

          <el-table-column prop="sortOrder" label="排序" width="82" sortable="custom" />
          <el-table-column prop="name" label="客户名称" min-width="150" sortable="custom">
            <template #default="{ row }">
              <strong>{{ row.name }}</strong>
            </template>
          </el-table-column>
          <el-table-column label="手机号" min-width="150">
            <template #default="{ row }">
              <div class="v2-sensitive-cell">
                <span>{{ row.maskedPhone || '-' }}</span>
                <AppButton
                  v-if="row.hasPhone && canRevealPhone"
                  icon-only
                  size="small"
                  variant="ghost"
                  title="查看完整手机号"
                  @click="openRevealPhone(row)"
                >
                  <el-icon><View /></el-icon>
                </AppButton>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="wechat" label="微信" min-width="130">
            <template #default="{ row }">{{ row.wechat || '-' }}</template>
          </el-table-column>
          <el-table-column label="来源" min-width="120">
            <template #default="{ row }">{{ row.source?.name || '-' }}</template>
          </el-table-column>
          <el-table-column label="标签" min-width="170">
            <template #default="{ row }">
              <div v-if="row.tags.length" class="v2-record-tags">
                <el-tag v-for="tag in row.tags" :key="tag.id" effect="plain">{{ tag.name }}</el-tag>
              </div>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column label="常开业务" min-width="190">
            <template #default="{ row }">
              <div v-if="row.services.length" class="v2-record-tags">
                <el-tag
                  v-for="service in row.services"
                  :key="service.id"
                  type="info"
                  effect="plain"
                >
                  {{ service.name }}
                </el-tag>
              </div>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column prop="remark" label="备注" min-width="170">
            <template #default="{ row }">{{ row.remark || '-' }}</template>
          </el-table-column>
          <el-table-column prop="recordStatus" label="状态" width="100" sortable="custom">
            <template #default="{ row }">
              <el-tag :type="row.recordStatus === 'active' ? 'success' : 'info'" effect="plain">
                {{ row.recordStatus === 'active' ? '启用' : '停用' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="updatedAt" label="更新时间" min-width="165" sortable="custom">
            <template #default="{ row }">{{ formatDate(row.updatedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="230" fixed="right">
            <template #default="{ row }">
              <div class="v2-record-actions">
                <AppButton v-if="canUpdate" size="small" variant="ghost" @click="openEdit(row)">
                  <el-icon><Edit /></el-icon>
                  编辑
                </AppButton>
                <AppButton
                  v-if="canUpdate"
                  size="small"
                  :variant="row.recordStatus === 'active' ? 'soft' : 'success'"
                  @click="toggleStatus(row)"
                >
                  <el-icon>
                    <VideoPause v-if="row.recordStatus === 'active'" />
                    <VideoPlay v-else />
                  </el-icon>
                  {{ row.recordStatus === 'active' ? '停用' : '启用' }}
                </AppButton>
                <AppButton v-if="canDelete" size="small" variant="danger" @click="openDelete(row)">
                  <el-icon><Delete /></el-icon>
                  删除
                </AppButton>
              </div>
            </template>
          </el-table-column>
        </el-table>

        <div class="v2-records-mobile-list">
          <article v-for="item in items" :key="item.id" class="v2-records-mobile-item">
            <header>
              <div>
                <strong>{{ item.name }}</strong>
                <span>{{ item.source?.name || '未设置来源' }}</span>
              </div>
              <el-tag :type="item.recordStatus === 'active' ? 'success' : 'info'" effect="plain">
                {{ item.recordStatus === 'active' ? '启用' : '停用' }}
              </el-tag>
            </header>
            <dl>
              <div>
                <dt>手机号</dt>
                <dd>{{ item.maskedPhone || '-' }}</dd>
              </div>
              <div>
                <dt>微信</dt>
                <dd>{{ item.wechat || '-' }}</dd>
              </div>
              <div>
                <dt>标签</dt>
                <dd>{{ item.tags.map((tag) => tag.name).join('、') || '-' }}</dd>
              </div>
              <div>
                <dt>常开业务</dt>
                <dd>{{ item.services.map((service) => service.name).join('、') || '-' }}</dd>
              </div>
            </dl>
            <footer>
              <AppButton
                v-if="item.hasPhone && canRevealPhone"
                size="small"
                variant="ghost"
                @click="openRevealPhone(item)"
              >
                查看手机号
              </AppButton>
              <div class="v2-record-actions">
                <AppButton v-if="canUpdate" size="small" variant="ghost" @click="openEdit(item)">
                  编辑
                </AppButton>
                <AppButton v-if="canUpdate" size="small" variant="soft" @click="toggleStatus(item)">
                  {{ item.recordStatus === 'active' ? '停用' : '启用' }}
                </AppButton>
                <AppButton v-if="canDelete" size="small" variant="danger" @click="openDelete(item)">
                  删除
                </AppButton>
              </div>
            </footer>
          </article>
          <div v-if="!items.length" class="v2-records-empty">
            <strong>暂无客户资料</strong>
            <span>当前筛选条件下没有数据</span>
            <AppButton v-if="canCreate" variant="primary" @click="openCreate">新增客户</AppButton>
          </div>
        </div>

        <footer class="v2-records-pagination">
          <span>共 {{ total }} 条</span>
          <el-pagination
            v-model:current-page="query.page"
            v-model:page-size="query.pageSize"
            background
            :page-sizes="[10, 20, 50, 100]"
            layout="sizes, prev, pager, next"
            :total="total"
            @current-change="loadCustomers"
            @size-change="handlePageSizeChange"
          />
        </footer>
      </section>
    </V2AsyncRegion>

    <V2FormDrawer
      v-model="drawerVisible"
      :title="editingItem ? '编辑客户' : '新增客户'"
      :confirm-text="editingItem ? '保存修改' : '确认新增'"
      :confirm-loading="saving"
      :confirm-disabled="!form.name.trim()"
      @confirm="submitForm"
    >
      <el-form ref="formRef" :model="form" :rules="formRules" label-position="top">
        <el-form-item label="客户名称" prop="name">
          <el-input v-model="form.name" maxlength="120" show-word-limit />
        </el-form-item>
        <el-form-item label="手机号">
          <el-input
            v-model="form.phone"
            :disabled="form.clearPhone"
            :placeholder="editingItem?.hasPhone ? '留空保持原手机号' : '请输入手机号'"
          />
          <el-checkbox v-if="editingItem?.hasPhone" v-model="form.clearPhone">
            清空已保存手机号
          </el-checkbox>
        </el-form-item>
        <el-form-item label="微信">
          <el-input v-model="form.wechat" maxlength="120" />
        </el-form-item>
        <el-form-item label="客户来源">
          <el-select v-model="form.sourceOptionId" clearable filterable placeholder="选择客户来源">
            <el-option
              v-for="option in sourceOptions"
              :key="option.id"
              :label="option.name"
              :value="option.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="客户标签">
          <el-select
            v-model="form.tagOptionIds"
            multiple
            collapse-tags
            collapse-tags-tooltip
            filterable
            placeholder="选择客户标签"
          >
            <el-option
              v-for="option in tagOptions"
              :key="option.id"
              :label="option.name"
              :value="option.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="常开业务">
          <el-select
            v-model="form.serviceOptionIds"
            multiple
            collapse-tags
            collapse-tags-tooltip
            filterable
            placeholder="选择常开业务"
          >
            <el-option
              v-for="option in serviceOptions"
              :key="option.id"
              :label="selectorLabel(option)"
              :value="option.id"
            />
          </el-select>
        </el-form-item>
        <div class="v2-record-form-grid">
          <el-form-item label="排序">
            <el-input-number
              v-model="form.sortOrder"
              :min="0"
              :max="99999"
              :step="10"
              controls-position="right"
            />
          </el-form-item>
          <el-form-item label="资料状态">
            <el-switch v-model="form.active" active-text="启用" inactive-text="停用" />
          </el-form-item>
        </div>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="3" maxlength="500" />
        </el-form-item>
      </el-form>
    </V2FormDrawer>

    <el-dialog v-model="revealDialogVisible" title="查看完整手机号" width="min(440px, 92vw)">
      <el-form label-position="top">
        <el-form-item label="查看原因" required>
          <el-input v-model="revealForm.reason" maxlength="200" />
        </el-form-item>
        <el-form-item label="审批编号">
          <el-input v-model="revealForm.approvalId" placeholder="可选" />
        </el-form-item>
        <el-form-item v-if="revealForm.phone" label="完整手机号">
          <el-input v-model="revealForm.phone" readonly />
        </el-form-item>
      </el-form>
      <template #footer>
        <AppButton variant="ghost" @click="revealDialogVisible = false">关闭</AppButton>
        <AppButton
          variant="primary"
          :loading="revealing"
          :disabled="!revealForm.reason.trim()"
          @click="revealPhone"
        >
          查看
        </AppButton>
      </template>
    </el-dialog>

    <V2ConfirmDialog
      v-model="deleteDialogVisible"
      title="删除客户"
      :message="`确认删除“${deletingItem?.name ?? ''}”？该操作会软删除资料。`"
      confirm-text="确认删除"
      danger
      :confirm-loading="deleting"
      @confirm="confirmDelete"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  Delete,
  Edit,
  Plus,
  Refresh,
  Search,
  VideoPause,
  VideoPlay,
  View
} from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import type { FormInstance, FormRules } from 'element-plus';
import AppButton from '@/components/ui/AppButton.vue';
import { getApiErrorMessage } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { idBusinessV2CustomersApi } from '@/v2/api/customers';
import { useV2ModuleRefresh } from '@/v2/composables/useV2Query';
import V2ConfirmDialog from '@/v2/components/V2ConfirmDialog.vue';
import V2FormDrawer from '@/v2/components/V2FormDrawer.vue';
import V2AsyncRegion from '@/v2/components/V2AsyncRegion.vue';
import V2FilterDisclosure from '@/v2/components/V2FilterDisclosure.vue';
import type { V2OptionSelector } from '@/v2/types/options';
import type { CreateV2CustomerInput, V2Customer, V2RecordStatus } from '@/v2/types/records';
import '@/v2/styles/records.css';

interface CustomerFormState {
  name: string;
  phone: string;
  clearPhone: boolean;
  wechat: string;
  sourceOptionId: string;
  tagOptionIds: string[];
  serviceOptionIds: string[];
  sortOrder: number;
  active: boolean;
  remark: string;
}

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
  sortBy: 'sortOrder' as
    | 'sortOrder'
    | 'name'
    | 'wechat'
    | 'recordStatus'
    | 'createdAt'
    | 'updatedAt',
  sortOrder: 'asc' as 'asc' | 'desc'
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

function emptyForm(): CustomerFormState {
  return {
    name: '',
    phone: '',
    clearPhone: false,
    wechat: '',
    sourceOptionId: '',
    tagOptionIds: [],
    serviceOptionIds: [],
    sortOrder: 0,
    active: true,
    remark: ''
  };
}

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

function handleSortChange(sort: { prop?: string; order?: 'ascending' | 'descending' | null }) {
  const supported = [
    'sortOrder',
    'name',
    'wechat',
    'recordStatus',
    'createdAt',
    'updatedAt'
  ] as const;
  query.sortBy =
    sort.prop && supported.includes(sort.prop as (typeof supported)[number])
      ? (sort.prop as typeof query.sortBy)
      : 'sortOrder';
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
    sortOrder: item.sortOrder,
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
    sortOrder: form.sortOrder,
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
</script>
