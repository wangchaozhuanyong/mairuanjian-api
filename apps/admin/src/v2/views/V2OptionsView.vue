<template>
  <section class="v2-options-page">
    <V2AsyncRegion
      :loading="typesLoading || isInitialLoading"
      :resolved="Boolean(typeDefinitions.length)"
      :error="typesError"
      loading-title="正在加载选项类型"
      refreshing-title="正在更新选项类型"
      error-title="选项类型加载失败"
      @retry="loadInitialData"
    >
      <div class="v2-options-workspace">
        <aside class="v2-options-type-nav v2-options-type-strip" aria-label="选项类型">
          <button
            v-for="definition in typeDefinitions"
            :key="definition.type"
            type="button"
            :class="{ 'is-active': selectedType === definition.type }"
            :aria-pressed="selectedType === definition.type"
            @click="handleTypeChange(definition.type)"
          >
            <el-icon>
              <component :is="optionTypeIcons[definition.type]" />
            </el-icon>
            {{ definition.label }}
          </button>
        </aside>

        <div class="v2-options-content">
          <section class="v2-options-toolbar" aria-label="选项筛选">
            <el-input
              v-model="query.keyword"
              clearable
              :disabled="loading"
              placeholder="搜索选项名称或备注"
              aria-label="搜索选项"
              @keyup.enter="handleSearch"
              @clear="handleSearch"
            />

            <el-select
              v-model="query.status"
              clearable
              :disabled="loading"
              placeholder="全部状态"
              aria-label="筛选状态"
              @change="handleFilterChange"
            >
              <el-option label="启用" value="active" />
              <el-option label="停用" value="disabled" />
            </el-select>

            <div class="v2-options-toolbar__actions">
              <AppButton icon-only title="搜索" :disabled="loading" @click="handleSearch">
                <el-icon><Search /></el-icon>
              </AppButton>
              <AppButton icon-only title="刷新" :loading="loading" @click="handleRefresh">
                <el-icon><Refresh /></el-icon>
              </AppButton>
              <AppButton variant="primary" :disabled="loading" @click="openCreate">
                <el-icon><Plus /></el-icon>
                新增{{ selectedTypeDefinition?.label ?? '选项' }}
              </AppButton>
            </div>
          </section>

          <div class="v2-options-context">
            <span>选项类型</span>
            <strong>{{ selectedTypeDefinition?.label ?? '选项' }}</strong>
            <FeatureHelp
              class="v2-options-context__help"
              :title="selectedTypeDefinition?.label ?? '选项'"
              text="系统固定属性只在对应记录中标识。"
              placement="right"
            />
          </div>

          <V2AsyncRegion
            :loading="loading"
            :resolved="listResolved"
            :error="listError"
            :refreshing-title="`正在加载${selectedTypeDefinition?.label ?? '选项'}`"
            loading-title="正在加载选项"
            error-title="选项数据加载失败"
            @retry="handleRetry"
          >
            <section class="v2-options-list">
              <el-table
                :key="renderedType"
                :aria-busy="loading"
                scrollbar-always-on
                show-overflow-tooltip
                class="v2-options-table"
                :data="items"
                row-key="id"
                @sort-change="handleSortChange"
              >
                <template #empty>
                  <div class="v2-options-empty">
                    <strong>暂无{{ activeTypeDefinition?.label }}</strong>
                    <span>当前筛选条件下没有数据</span>
                    <AppButton variant="primary" @click="openCreate">
                      <el-icon><Plus /></el-icon>
                      新增{{ activeTypeDefinition?.label }}
                    </AppButton>
                  </div>
                </template>

                <el-table-column prop="name" label="选项名称" min-width="180" sortable="custom">
                  <template #default="{ row }">
                    <strong class="v2-table-cell">{{ row.name }}</strong>
                  </template>
                </el-table-column>
                <el-table-column prop="remark" label="备注" min-width="180" show-overflow-tooltip />

                <el-table-column
                  v-if="activeTypeDefinition?.parentType"
                  label="上级选项"
                  min-width="160"
                >
                  <template #default="{ row }">{{ row.parent?.name ?? '-' }}</template>
                </el-table-column>

                <el-table-column
                  v-if="activeTypeDefinition?.requiresCountry"
                  label="上级国家"
                  min-width="130"
                >
                  <template #default="{ row }">{{ row.country?.name ?? '-' }}</template>
                </el-table-column>

                <el-table-column
                  v-if="activeTypeDefinition?.supportsBusinessAmount"
                  label="业务金额"
                  min-width="130"
                >
                  <template #default="{ row }">
                    {{ formatDecimal(row.businessAmount ?? '0') }} {{ row.currencyCode ?? '-' }}
                  </template>
                </el-table-column>

                <el-table-column
                  v-if="activeTypeDefinition?.supportsCurrency"
                  label="默认货币"
                  min-width="110"
                >
                  <template #default="{ row }">{{ row.currencyCode ?? '-' }}</template>
                </el-table-column>

                <el-table-column
                  v-if="activeTypeDefinition?.supportsFees"
                  label="固定手续费"
                  min-width="130"
                >
                  <template #default="{ row }">¥{{ formatDecimal(row.fixedFee) }}</template>
                </el-table-column>

                <el-table-column
                  v-if="activeTypeDefinition?.supportsFees"
                  label="百分比手续费"
                  min-width="140"
                >
                  <template #default="{ row }">{{ formatDecimal(row.percentageFee) }}%</template>
                </el-table-column>

                <el-table-column prop="sortOrder" label="排序" width="90" sortable="custom" />

                <el-table-column label="属性" width="110">
                  <template #default="{ row }">
                    <el-tag v-if="row.isSystem" type="warning" effect="plain">系统固定</el-tag>
                    <span v-else>-</span>
                  </template>
                </el-table-column>

                <el-table-column prop="status" label="状态" width="100" sortable="custom">
                  <template #default="{ row }">
                    <el-tag :type="row.status === 'active' ? 'success' : 'info'" effect="plain">
                      {{ row.status === 'active' ? '启用' : '停用' }}
                    </el-tag>
                  </template>
                </el-table-column>

                <el-table-column
                  prop="updatedAt"
                  label="更新时间"
                  min-width="170"
                  sortable="custom"
                >
                  <template #default="{ row }">{{ formatDate(row.updatedAt) }}</template>
                </el-table-column>

                <el-table-column label="操作" width="170" fixed="right">
                  <template #default="{ row }">
                    <div class="v2-options-actions">
                      <AppButton
                        size="small"
                        variant="ghost"
                        :disabled="row.isSystem"
                        :title="row.isSystem ? '系统固定选项不能编辑' : '编辑选项'"
                        @click="openEdit(row)"
                      >
                        <el-icon><Edit /></el-icon>
                        编辑
                      </AppButton>
                      <AppButton
                        size="small"
                        variant="danger"
                        :disabled="row.isSystem || row.childCount > 0"
                        :title="getDeleteTitle(row)"
                        @click="openDelete(row)"
                      >
                        <el-icon><Delete /></el-icon>
                        删除
                      </AppButton>
                    </div>
                  </template>
                </el-table-column>
              </el-table>

              <div class="v2-options-mobile-list">
                <article v-for="item in items" :key="item.id" class="v2-options-mobile-item">
                  <header>
                    <div class="v2-option-name">
                      <strong>{{ item.name }}</strong>
                      <span>{{ item.parent?.name || activeTypeDefinition?.label }}</span>
                    </div>
                    <el-tag :type="item.status === 'active' ? 'success' : 'info'" effect="plain">
                      {{ item.status === 'active' ? '启用' : '停用' }}
                    </el-tag>
                  </header>

                  <dl>
                    <div v-if="activeTypeDefinition?.requiresCountry">
                      <dt>上级国家</dt>
                      <dd>{{ item.country?.name ?? '-' }}</dd>
                    </div>
                    <div v-if="activeTypeDefinition?.supportsBusinessAmount">
                      <dt>业务金额</dt>
                      <dd>
                        {{ formatDecimal(item.businessAmount ?? '0') }}
                        {{ item.currencyCode ?? '-' }}
                      </dd>
                    </div>
                    <div v-if="activeTypeDefinition?.supportsCurrency">
                      <dt>默认货币</dt>
                      <dd>{{ item.currencyCode ?? '-' }}</dd>
                    </div>
                    <div v-if="activeTypeDefinition?.supportsFees">
                      <dt>固定手续费</dt>
                      <dd>¥{{ formatDecimal(item.fixedFee) }}</dd>
                    </div>
                    <div v-if="activeTypeDefinition?.supportsFees">
                      <dt>百分比手续费</dt>
                      <dd>{{ formatDecimal(item.percentageFee) }}%</dd>
                    </div>
                    <div>
                      <dt>排序</dt>
                      <dd>{{ item.sortOrder }}</dd>
                    </div>
                    <div>
                      <dt>更新时间</dt>
                      <dd>{{ formatDate(item.updatedAt) }}</dd>
                    </div>
                  </dl>

                  <footer>
                    <el-tag v-if="item.isSystem" type="warning" effect="plain">系统固定</el-tag>
                    <span v-else />
                    <div class="v2-options-actions">
                      <AppButton
                        size="small"
                        variant="ghost"
                        :disabled="item.isSystem"
                        @click="openEdit(item)"
                      >
                        编辑
                      </AppButton>
                      <AppButton
                        size="small"
                        variant="danger"
                        :disabled="item.isSystem || item.childCount > 0"
                        @click="openDelete(item)"
                      >
                        删除
                      </AppButton>
                    </div>
                  </footer>
                </article>

                <div v-if="!items.length" class="v2-options-empty">
                  <strong>暂无{{ activeTypeDefinition?.label }}</strong>
                  <span>当前筛选条件下没有数据</span>
                  <AppButton variant="primary" @click="openCreate">新增</AppButton>
                </div>
              </div>

              <footer class="v2-options-pagination">
                <span>共 {{ total }} 条</span>
                <el-pagination
                  v-model:current-page="query.page"
                  v-model:page-size="query.pageSize"
                  v-pagination-label
                  background
                  :disabled="loading"
                  :page-sizes="[10, 20, 50, 100]"
                  layout="sizes, prev, pager, next"
                  :total="total"
                  @current-change="handlePageChange"
                  @size-change="handlePageSizeChange"
                />
              </footer>
            </section>
          </V2AsyncRegion>
        </div>
      </div>
    </V2AsyncRegion>

    <V2FormDrawer
      v-model="drawerVisible"
      :title="editingItem ? '编辑选项' : '新增选项'"
      :confirm-text="editingItem ? '保存修改' : '确认新增'"
      :confirm-loading="saving"
      :confirm-disabled="submitDisabled"
      @confirm="submitForm"
    >
      <el-form ref="formRef" :model="form" :rules="formRules" label-position="top">
        <el-form-item label="选项类型" prop="type">
          <el-select
            v-model="form.type"
            :disabled="Boolean(editingItem)"
            @change="handleFormTypeChange"
          >
            <el-option
              v-for="definition in typeDefinitions"
              :key="definition.type"
              :label="definition.label"
              :value="definition.type"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="选项名称" prop="name">
          <el-input v-model="form.name" maxlength="160" show-word-limit />
        </el-form-item>

        <el-form-item
          v-if="formTypeDefinition?.requiresCountry"
          label="上级国家"
          prop="countryOptionId"
          required
        >
          <el-select
            v-model="form.countryOptionId"
            filterable
            :loading="countryOptionsLoading"
            placeholder="选择国家"
          >
            <el-option
              v-for="option in countryOptions"
              :key="option.id"
              :label="`${option.name} / ${option.currencyCode ?? '未设置货币'}`"
              :value="option.id"
              :disabled="!option.currencyCode"
            />
          </el-select>
        </el-form-item>

        <el-form-item
          v-if="formTypeDefinition?.parentType"
          :label="`上级${parentTypeLabel}`"
          prop="parentId"
          required
        >
          <el-select
            v-model="form.parentId"
            filterable
            :loading="parentOptionsLoading"
            :placeholder="`选择${parentTypeLabel}`"
          >
            <el-option
              v-for="option in parentOptions"
              :key="option.id"
              :label="getSelectorLabel(option)"
              :value="option.id"
            />
          </el-select>
        </el-form-item>

        <el-form-item v-if="formTypeDefinition?.supportsCurrency" label="默认货币" required>
          <el-select
            v-model="form.currencyCode"
            filterable
            allow-create
            default-first-option
            placeholder="选择或输入 3 位货币代码"
          >
            <el-option
              v-for="currency in currencyOptions"
              :key="currency"
              :label="currency"
              :value="currency"
            />
          </el-select>
        </el-form-item>

        <div v-if="formTypeDefinition?.supportsBusinessAmount" class="v2-options-fee-grid">
          <el-form-item label="业务金额" required>
            <el-input-number
              v-model="form.businessAmount"
              :min="0.0001"
              :max="99999999999999"
              :precision="4"
              :step="1"
              controls-position="right"
            />
          </el-form-item>
          <el-form-item label="业务货币">
            <el-input :model-value="selectedServiceCurrency" disabled />
          </el-form-item>
        </div>

        <div v-if="formTypeDefinition?.supportsFees" class="v2-options-fee-grid">
          <el-form-item label="固定手续费">
            <el-input-number
              v-model="form.fixedFee"
              :min="0"
              :max="99999999"
              :precision="4"
              :step="0.1"
              controls-position="right"
            />
          </el-form-item>
          <el-form-item label="百分比手续费">
            <el-input-number
              v-model="form.percentageFee"
              :min="0"
              :max="100"
              :precision="4"
              :step="0.1"
              controls-position="right"
            />
          </el-form-item>
        </div>

        <el-form-item label="排序">
          <el-input-number
            v-model="form.sortOrder"
            :min="0"
            :max="99999"
            :step="10"
            controls-position="right"
          />
        </el-form-item>

        <el-form-item label="状态">
          <el-switch
            v-model="form.active"
            active-text="启用"
            inactive-text="停用"
            :disabled="Boolean(editingItem?.isSystem)"
          />
        </el-form-item>

        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="3" maxlength="500" />
        </el-form-item>
      </el-form>
    </V2FormDrawer>

    <V2ConfirmDialog
      v-model="deleteDialogVisible"
      title="删除选项"
      :message="`确认删除“${deletingItem?.name ?? ''}”？删除后不会出现在后续业务选择中。`"
      confirm-text="确认删除"
      danger
      :confirm-loading="deleting"
      @confirm="confirmDelete"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, type Component } from 'vue';
import {
  Box,
  CircleCheck,
  CreditCard,
  Delete,
  Edit,
  Files,
  Location,
  Plus,
  PriceTag,
  Refresh,
  Search,
  Tickets,
  User,
  Wallet
} from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import type { FormInstance, FormRules } from 'element-plus';
import AppButton from '@/components/ui/AppButton.vue';
import FeatureHelp from '@/components/ui/FeatureHelp.vue';
import { getApiErrorMessage } from '@/api/client';
import { idBusinessV2OptionsApi } from '@/v2/api/options';
import { useV2ModuleRefresh } from '@/v2/composables/useV2Query';
import V2ConfirmDialog from '@/v2/components/V2ConfirmDialog.vue';
import V2FormDrawer from '@/v2/components/V2FormDrawer.vue';
import V2AsyncRegion from '@/v2/components/V2AsyncRegion.vue';
import type {
  CreateV2OptionInput,
  V2Option,
  V2OptionSelector,
  V2OptionStatus,
  V2OptionType,
  V2OptionTypeDefinition
} from '@/v2/types/options';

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
const formRef = ref<FormInstance>();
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
    Boolean(formTypeDefinition.value?.supportsCurrency && !/^[A-Z]{3}$/.test(form.currencyCode)) ||
    Boolean(formTypeDefinition.value?.supportsBusinessAmount && form.businessAmount <= 0) ||
    parentOptionsLoading.value ||
    countryOptionsLoading.value
);

const formRules: FormRules<OptionFormState> = {
  type: [{ required: true, message: '请选择选项类型', trigger: 'change' }],
  name: [{ required: true, message: '请输入选项名称', trigger: 'blur' }]
};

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

  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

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
</script>

<style scoped>
.v2-options-page {
  display: grid;
  min-width: 0;
  gap: 14px;
}

.v2-options-header-status {
  display: flex;
  align-items: center;
  gap: 8px;
}

.v2-options-header-status span {
  color: var(--v2-text-soft);
  font-size: 12px;
}

.v2-options-initial-state {
  min-height: 320px;
}

.v2-options-workspace {
  display: grid;
  min-width: 0;
  grid-template-columns: 190px minmax(0, 1fr);
  overflow: hidden;
  border: 1px solid var(--v2-border);
  border-radius: 7px;
  background: var(--v2-surface);
}

.v2-options-type-nav {
  display: grid;
  min-width: 0;
  align-content: start;
  padding: 10px 0;
  border-right: 1px solid var(--v2-border);
  background: var(--v2-surface-muted);
}

.v2-options-type-nav button {
  display: grid;
  width: 100%;
  min-height: 42px;
  grid-template-columns: 20px minmax(0, 1fr);
  align-items: center;
  gap: 9px;
  padding: 9px 14px;
  border: 0;
  border-right: 2px solid transparent;
  background: transparent;
  color: var(--v2-text-soft);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  text-align: left;
}

.v2-options-type-nav button:hover {
  background: var(--v2-surface-hover);
  color: var(--v2-text);
}

.v2-options-type-nav button:focus-visible {
  outline: none;
  box-shadow: inset var(--v2-focus);
}

.v2-options-type-nav button.is-active {
  border-right-color: var(--v2-accent);
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-weight: 700;
}

.v2-options-content {
  display: grid;
  min-width: 0;
  align-content: start;
  gap: 12px;
  padding: 14px;
}

.v2-options-context {
  display: flex;
  min-height: 28px;
  align-items: baseline;
  gap: 8px;
  padding-inline: 2px;
}

.v2-options-context span {
  color: var(--v2-text-soft);
  font-size: 11px;
}

.v2-options-context strong {
  font-size: 13px;
}

.v2-options-context__help {
  margin-left: 0;
}

.v2-options-toolbar {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(240px, 1fr) 180px auto;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border: 0;
  border-bottom: 1px solid var(--v2-border);
  border-radius: 6px;
  background: var(--v2-surface);
  padding: 0 0 12px;
}

.v2-options-toolbar__actions,
.v2-options-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.v2-options-list {
  position: relative;
  min-width: 0;
  min-height: 320px;
  overflow: hidden;
  border: 1px solid var(--v2-border);
  border-radius: 6px;
  background: var(--v2-surface);
}

.v2-option-name {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.v2-option-name strong {
  overflow: hidden;
  color: var(--v2-text);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.v2-option-name span {
  overflow: hidden;
  color: var(--v2-text-soft);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.v2-options-empty {
  display: grid;
  min-height: 260px;
  place-content: center;
  justify-items: center;
  gap: 8px;
  color: var(--v2-text-soft);
}

.v2-options-empty strong {
  color: var(--v2-text);
  font-size: 14px;
}

.v2-options-empty span {
  font-size: 12px;
}

.v2-options-pagination {
  display: flex;
  min-height: 58px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-top: 1px solid var(--v2-border-soft);
}

.v2-options-pagination > span {
  color: var(--v2-text-soft);
  font-size: 12px;
}

.v2-options-mobile-list {
  display: none;
}

.v2-options-fee-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.v2-options-fee-grid .el-input-number,
.v2-form-drawer__body .el-select,
.v2-form-drawer__body .el-input-number {
  width: 100%;
}

@media (max-width: 1050px) {
  .v2-options-workspace {
    grid-template-columns: 1fr;
  }

  .v2-options-type-nav {
    display: flex;
    overflow-x: auto;
    border-right: 0;
    border-bottom: 1px solid var(--v2-border);
  }

  .v2-options-type-nav button {
    width: auto;
    min-width: 128px;
    border-right: 0;
    border-bottom: 2px solid transparent;
  }

  .v2-options-type-nav button.is-active {
    border-right-color: transparent;
    border-bottom-color: var(--v2-accent);
  }

  .v2-options-content {
    padding: 10px;
  }

  .v2-options-toolbar {
    grid-template-columns: minmax(0, 1fr) 120px;
  }

  .v2-options-toolbar__actions {
    grid-column: 1 / -1;
  }

  .v2-options-toolbar__actions .app-button--primary {
    flex: 1;
  }

  .v2-options-table {
    display: none;
  }

  .v2-options-mobile-list {
    display: grid;
    gap: 8px;
    padding: 10px;
  }

  .v2-options-mobile-item {
    display: grid;
    gap: 12px;
    padding: 12px;
    border: 1px solid var(--v2-border-soft);
    border-radius: 6px;
    background: var(--v2-surface);
  }

  .v2-options-mobile-item header,
  .v2-options-mobile-item footer {
    display: flex;
    min-width: 0;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .v2-options-mobile-item dl {
    display: grid;
    margin: 0;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .v2-options-mobile-item dl div {
    min-width: 0;
  }

  .v2-options-mobile-item dt {
    margin-bottom: 3px;
    color: var(--v2-text-soft);
    font-size: 11px;
  }

  .v2-options-mobile-item dd {
    overflow: hidden;
    margin: 0;
    color: var(--v2-text);
    font-size: 12px;
    font-weight: var(--v3-font-weight-semibold);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .v2-options-pagination {
    align-items: flex-start;
    flex-direction: column;
  }

  .v2-options-pagination .el-pagination {
    max-width: 100%;
    overflow-x: auto;
  }

  .v2-options-fee-grid {
    grid-template-columns: 1fr;
    gap: 0;
  }
}

@media (max-width: 560px) {
  .v2-options-type-nav {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    overflow: visible;
    padding: 10px;
  }

  .v2-options-type-nav button {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    border: 1px solid var(--v2-border);
    border-radius: 6px;
    background: var(--v2-surface);
    white-space: nowrap;
  }

  .v2-options-type-nav button.is-active {
    border-color: var(--v2-accent);
    background: var(--v2-accent-soft);
  }
}
</style>
