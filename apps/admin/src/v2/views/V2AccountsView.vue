<template>
  <section class="v2-records-page">
    <header class="v2-module-header">
      <div>
        <p>业务数据 / ID 录入</p>
        <h1>ID 录入</h1>
      </div>
      <div class="v2-records-header-status">
        <el-tag type="success" effect="plain">真实数据</el-tag>
        <span>{{ total }} 条</span>
      </div>
    </header>

    <section class="v2-records-toolbar v2-records-toolbar--accounts" aria-label="ID筛选">
      <el-input
        v-model="query.keyword"
        clearable
        placeholder="ID账号、手机号、供应商"
        aria-label="搜索ID资料"
        @keyup.enter="handleSearch"
        @clear="handleSearch"
      />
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
      <el-select
        v-model="query.statusOptionId"
        clearable
        placeholder="全部ID状态"
        aria-label="筛选ID状态"
        @change="handleFilterChange"
      >
        <el-option
          v-for="option in statusOptions"
          :key="option.id"
          :label="option.name"
          :value="option.id"
        />
      </el-select>
      <el-select
        v-model="query.supplierOptionId"
        clearable
        placeholder="全部供应商"
        aria-label="筛选ID供应商"
        @change="handleFilterChange"
      >
        <el-option
          v-for="option in supplierOptions"
          :key="option.id"
          :label="option.name"
          :value="option.id"
        />
      </el-select>
      <el-select
        v-model="query.recordStatus"
        clearable
        placeholder="全部资料状态"
        aria-label="筛选资料状态"
        @change="handleFilterChange"
      >
        <el-option label="启用" value="active" />
        <el-option label="停用" value="disabled" />
      </el-select>
      <div class="v2-records-toolbar__actions">
        <AppButton icon-only title="搜索" @click="handleSearch">
          <el-icon><Search /></el-icon>
        </AppButton>
        <AppButton icon-only title="刷新" :loading="loading" @click="loadAccounts">
          <el-icon><Refresh /></el-icon>
        </AppButton>
        <AppButton variant="ghost" @click="downloadImportTemplate">
          <el-icon><Download /></el-icon>
          导出模板
        </AppButton>
        <AppButton v-if="canImport" variant="soft" @click="selectImportFile">
          <el-icon><Upload /></el-icon>
          导入
        </AppButton>
        <AppButton variant="soft" :loading="exporting" @click="exportAccounts">
          <el-icon><Download /></el-icon>
          导出
        </AppButton>
        <AppButton v-if="canCreate" variant="primary" @click="openCreate">
          <el-icon><Plus /></el-icon>
          新增 ID
        </AppButton>
        <input
          ref="importFileInput"
          class="v2-sr-only"
          type="file"
          accept=".csv,text/csv"
          @change="handleImportFile"
        />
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
      title="正在加载 ID 资料"
    />
    <V2PageState
      v-else-if="listError && !items.length && !hasLoadedOnce"
      state="error"
      title="ID 资料加载失败"
      :message="listError"
    >
      <AppButton variant="primary" @click="loadAccounts">重新加载</AppButton>
    </V2PageState>

    <section v-else class="v2-records-list">
      <el-table
        :aria-busy="loading"
        class="v2-records-table"
        :data="items"
        row-key="id"
        @sort-change="handleSortChange"
      >
        <template #empty>
          <div class="v2-records-empty">
            <strong>暂无 ID 资料</strong>
            <span>当前筛选条件下没有数据</span>
            <AppButton v-if="canCreate" variant="primary" @click="openCreate">新增 ID</AppButton>
          </div>
        </template>

        <el-table-column prop="sortOrder" label="排序" width="82" sortable="custom" />
        <el-table-column prop="appleId" label="ID 账号" min-width="205" sortable="custom">
          <template #default="{ row }">
            <div class="v2-sensitive-cell">
              <strong>{{ row.appleIdMasked }}</strong>
              <AppButton
                v-if="canRevealAppleId"
                size="small"
                variant="ghost"
                @click="openReveal(row, 'appleId')"
              >
                查看
              </AppButton>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="ID 密码" min-width="120">
          <template #default="{ row }">
            <div class="v2-sensitive-cell">
              <span>{{ row.hasPassword ? '已保存' : '-' }}</span>
              <AppButton
                v-if="row.hasPassword && canRevealPassword"
                size="small"
                variant="ghost"
                @click="openReveal(row, 'password')"
              >
                查看
              </AppButton>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="手机号码" min-width="150">
          <template #default="{ row }">
            <div class="v2-sensitive-cell">
              <span>{{ row.maskedPhone || '-' }}</span>
              <AppButton
                v-if="row.hasPhone && canRevealPhone"
                size="small"
                variant="ghost"
                @click="openReveal(row, 'phone')"
              >
                查看
              </AppButton>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="密保" min-width="180">
          <template #default="{ row }">
            <div class="v2-sensitive-cell">
              <span class="v2-account-security-text">
                {{ row.hasSecurityInfo ? '已保存' : '-' }}
              </span>
              <AppButton
                v-if="row.hasSecurityInfo && canRevealSecurity"
                size="small"
                variant="ghost"
                @click="openReveal(row, 'securityInfo')"
              >
                查看
              </AppButton>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="国家" min-width="110">
          <template #default="{ row }">{{ row.country.name }}</template>
        </el-table-column>
        <el-table-column prop="currentBalance" label="余额" min-width="105" sortable="custom">
          <template #default="{ row }">{{ formatDecimal(row.currentBalance) }}</template>
        </el-table-column>
        <el-table-column
          prop="balanceCostAmount"
          label="人民币成本"
          min-width="125"
          sortable="custom"
        >
          <template #default="{ row }">¥{{ formatDecimal(row.balanceCostAmount) }}</template>
        </el-table-column>
        <el-table-column prop="purchaseCost" label="ID购买成本" min-width="125" sortable="custom">
          <template #default="{ row }">¥{{ formatDecimal(row.purchaseCost) }}</template>
        </el-table-column>
        <el-table-column label="供应商" min-width="120">
          <template #default="{ row }">{{ row.supplier?.name || '-' }}</template>
        </el-table-column>
        <el-table-column label="ID 状态" min-width="110">
          <template #default="{ row }">
            <el-tag :type="row.status.code === 'normal' ? 'success' : 'warning'" effect="plain">
              {{ row.status.name }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="recordStatus" label="资料状态" width="105" sortable="custom">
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
              <strong>{{ item.appleIdMasked }}</strong>
              <span>{{ item.country.name }} / {{ item.supplier?.name || '未设置供应商' }}</span>
            </div>
            <el-tag :type="item.recordStatus === 'active' ? 'success' : 'info'" effect="plain">
              {{ item.recordStatus === 'active' ? '启用' : '停用' }}
            </el-tag>
          </header>
          <dl>
            <div>
              <dt>ID 状态</dt>
              <dd>{{ item.status.name }}</dd>
            </div>
            <div>
              <dt>手机号</dt>
              <dd>{{ item.maskedPhone || '-' }}</dd>
            </div>
            <div>
              <dt>ID 密码</dt>
              <dd>{{ item.hasPassword ? '已保存' : '-' }}</dd>
            </div>
            <div>
              <dt>密保</dt>
              <dd class="v2-account-security-text">
                {{ item.hasSecurityInfo ? '已保存' : '-' }}
              </dd>
            </div>
            <div>
              <dt>余额</dt>
              <dd>{{ formatDecimal(item.currentBalance) }}</dd>
            </div>
            <div>
              <dt>人民币成本</dt>
              <dd>¥{{ formatDecimal(item.balanceCostAmount) }}</dd>
            </div>
            <div>
              <dt>ID购买成本</dt>
              <dd>¥{{ formatDecimal(item.purchaseCost) }}</dd>
            </div>
            <div>
              <dt>更新时间</dt>
              <dd>{{ formatDate(item.updatedAt) }}</dd>
            </div>
          </dl>
          <footer>
            <div class="v2-record-actions">
              <AppButton
                v-if="canRevealAppleId"
                size="small"
                variant="ghost"
                @click="openReveal(item, 'appleId')"
              >
                查看 ID
              </AppButton>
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
          <strong>暂无 ID 资料</strong>
          <span>当前筛选条件下没有数据</span>
          <AppButton v-if="canCreate" variant="primary" @click="openCreate">新增 ID</AppButton>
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
          @current-change="loadAccounts"
          @size-change="handlePageSizeChange"
        />
      </footer>
    </section>

    <V2FormDrawer
      v-model="drawerVisible"
      :title="editingItem ? '编辑 ID' : '新增 ID'"
      :confirm-text="editingItem ? '保存修改' : '确认新增'"
      :confirm-loading="saving"
      :confirm-disabled="formDisabled"
      size="min(620px, 96vw)"
      @confirm="submitForm"
    >
      <el-form label-position="top" autocomplete="off">
        <el-form-item label="ID 账号" required>
          <el-input
            v-model="form.appleId"
            name="v2-apple-id-record"
            autocomplete="off"
            :placeholder="editingItem ? '留空表示不修改' : '输入 Apple ID'"
          />
        </el-form-item>
        <el-form-item label="ID 密码">
          <el-input
            v-model="form.password"
            type="password"
            name="v2-apple-id-record-password"
            autocomplete="new-password"
            show-password
            :placeholder="editingItem ? '留空表示不修改' : '输入密码'"
          />
        </el-form-item>
        <el-form-item label="手机号码">
          <el-input
            v-model="form.phone"
            name="v2-apple-id-record-phone"
            autocomplete="off"
            :placeholder="editingItem ? '留空表示不修改' : '输入手机号'"
          />
        </el-form-item>
        <el-form-item label="密保">
          <el-input
            v-model="form.securityInfo"
            name="v2-apple-id-record-security"
            autocomplete="off"
            type="textarea"
            :rows="3"
            :placeholder="editingItem ? '留空表示不修改' : '输入密保资料'"
          />
        </el-form-item>
        <div class="v2-record-form-grid">
          <el-form-item label="国家" required>
            <el-select v-model="form.countryOptionId" filterable placeholder="选择国家">
              <el-option
                v-for="option in countryOptions"
                :key="option.id"
                :label="option.name"
                :value="option.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="ID 状态" required>
            <el-select v-model="form.statusOptionId" filterable placeholder="选择 ID 状态">
              <el-option
                v-for="option in formStatusOptions"
                :key="option.id"
                :label="option.name"
                :value="option.id"
              />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="ID 供应商">
          <el-select v-model="form.supplierOptionId" clearable filterable placeholder="选择供应商">
            <el-option
              v-for="option in supplierOptions"
              :key="option.id"
              :label="option.name"
              :value="option.id"
            />
          </el-select>
        </el-form-item>
        <div class="v2-record-form-grid v2-record-form-grid--three">
          <el-form-item label="余额" :error="balanceInputError">
            <el-input
              v-model="form.currentBalance"
              inputmode="decimal"
              placeholder="0"
              :disabled="!canAdjustBalance"
            />
          </el-form-item>
          <el-form-item label="人民币成本" :error="balanceCostInputError">
            <el-input
              v-model="form.balanceCostAmount"
              inputmode="decimal"
              placeholder="0"
              :disabled="!canAdjustBalance"
            />
          </el-form-item>
          <el-form-item label="ID购买成本">
            <el-input-number
              v-model="form.purchaseCost"
              :min="0"
              :max="99999999"
              :precision="4"
              :step="1"
              controls-position="right"
            />
          </el-form-item>
        </div>
        <el-form-item
          v-if="editingItem && balanceChanged"
          label="余额修正原因"
          required
          :error="
            form.balanceAdjustmentReason.trim().length > 0 &&
            form.balanceAdjustmentReason.trim().length < 2
              ? '至少输入 2 个字'
              : ''
          "
        >
          <el-input
            v-model="form.balanceAdjustmentReason"
            type="textarea"
            :rows="2"
            maxlength="200"
            show-word-limit
            placeholder="说明本次余额或人民币成本修正原因"
          />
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

    <el-dialog
      v-model="importDialogVisible"
      title="导入 ID 资料"
      width="min(680px, 94vw)"
      destroy-on-close
    >
      <div class="v2-account-import-summary">
        <strong>{{ importFilename }}</strong>
        <div>
          <el-tag effect="plain">共 {{ importSourceRowCount }} 行</el-tag>
          <el-tag type="success" effect="plain">可导入 {{ importRows.length }} 行</el-tag>
          <el-tag v-if="importFailures.length" type="danger" effect="plain">
            失败 {{ importFailures.length }} 行
          </el-tag>
        </div>
      </div>

      <el-alert
        v-if="importCompleted"
        type="success"
        :title="`导入完成：成功 ${importSuccessCount} 条`"
        :closable="false"
        show-icon
      />

      <el-table
        v-if="importFailures.length"
        :data="importFailures"
        max-height="300"
        size="small"
        class="v2-account-import-errors"
      >
        <el-table-column prop="rowNumber" label="行号" width="80" />
        <el-table-column prop="reason" label="未导入原因" min-width="300" />
      </el-table>

      <template #footer>
        <AppButton variant="ghost" @click="importDialogVisible = false">
          {{ importCompleted ? '关闭' : '取消' }}
        </AppButton>
        <AppButton
          v-if="!importCompleted"
          variant="primary"
          :loading="importing"
          :disabled="!importRows.length"
          @click="confirmImport"
        >
          导入 {{ importRows.length }} 条
        </AppButton>
      </template>
    </el-dialog>

    <el-dialog
      v-model="revealDialogVisible"
      :title="`查看敏感资料 · ${revealTarget?.appleIdMasked ?? ''}`"
      width="min(480px, 92vw)"
      destroy-on-close
    >
      <el-alert
        type="warning"
        title="完整资料仅供必要业务核对，系统会记录查看人、字段和原因。"
        :closable="false"
        show-icon
      />
      <el-form class="v2-account-reveal-form" label-position="top">
        <el-form-item label="查看字段" required>
          <el-select v-model="revealForm.field" @change="revealForm.value = ''">
            <el-option
              v-for="option in revealFieldOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="查看原因" required>
          <el-input
            v-model="revealForm.reason"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            placeholder="例如：客户续费登录核对"
          />
        </el-form-item>
        <el-form-item label="审批编号">
          <el-input v-model="revealForm.approvalId" placeholder="可选" />
        </el-form-item>
        <el-form-item v-if="revealForm.value" label="完整资料">
          <el-input v-model="revealForm.value" type="textarea" :rows="3" readonly />
        </el-form-item>
      </el-form>
      <template #footer>
        <AppButton variant="ghost" @click="revealDialogVisible = false">关闭</AppButton>
        <AppButton
          variant="danger"
          :loading="revealing"
          :disabled="!revealForm.field || !revealForm.reason.trim()"
          @click="revealSecret"
        >
          查看完整资料
        </AppButton>
      </template>
    </el-dialog>

    <V2ConfirmDialog
      v-model="deleteDialogVisible"
      title="删除 ID"
      :message="`确认删除“${deletingItem?.appleIdMasked || ''}”？该操作会软删除资料。`"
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
  Download,
  Edit,
  Plus,
  Refresh,
  Search,
  Upload,
  VideoPause,
  VideoPlay
} from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import AppButton from '@/components/ui/AppButton.vue';
import { getApiErrorMessage } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { exportRowsToCsv } from '@/utils/exportCsv';
import { hasUserPermission } from '@/utils/permissions';
import { idBusinessV2AccountsApi } from '@/v2/api/accounts';
import { useV2ActivationRefresh } from '@/v2/composables/useV2Query';
import V2ConfirmDialog from '@/v2/components/V2ConfirmDialog.vue';
import V2FormDrawer from '@/v2/components/V2FormDrawer.vue';
import V2PageState from '@/v2/components/V2PageState.vue';
import { parseCsv, resolveAccountCountryCsvHeader } from '@/v2/utils/csv';
import type { V2OptionSelector } from '@/v2/types/options';
import type {
  CreateV2AccountInput,
  ImportV2AccountRowInput,
  UpdateV2AccountInput,
  V2Account,
  V2AccountSecretField,
  V2RecordStatus
} from '@/v2/types/records';
import '@/v2/styles/records.css';

interface AccountFormState {
  appleId: string;
  password: string;
  phone: string;
  securityInfo: string;
  countryOptionId: string;
  statusOptionId: string;
  supplierOptionId: string;
  currentBalance: string;
  balanceCostAmount: string;
  balanceAdjustmentReason: string;
  purchaseCost: number;
  sortOrder: number;
  active: boolean;
  remark: string;
}

interface AccountImportFailure {
  rowNumber: number;
  reason: string;
}

const ACCOUNT_IMPORT_HEADERS = [
  'ID账号',
  'ID密码',
  '手机号码',
  '密保',
  '国家',
  'ID状态',
  'ID供应商',
  '余额',
  '人民币成本',
  'ID购买成本',
  '排序',
  '资料状态',
  '备注'
] as const;

const authStore = useAuthStore();
const items = ref<V2Account[]>([]);
const total = ref(0);
const loading = ref(false);
const listError = ref('');
const countryOptions = ref<V2OptionSelector[]>([]);
const statusOptions = ref<V2OptionSelector[]>([]);
const supplierOptions = ref<V2OptionSelector[]>([]);
const drawerVisible = ref(false);
const saving = ref(false);
const editingItem = ref<V2Account | null>(null);
const deletingItem = ref<V2Account | null>(null);
const deleteDialogVisible = ref(false);
const deleting = ref(false);
const exporting = ref(false);
const importing = ref(false);
const importDialogVisible = ref(false);
const importFileInput = ref<HTMLInputElement | null>(null);
const importFilename = ref('');
const importRows = ref<ImportV2AccountRowInput[]>([]);
const importFailures = ref<AccountImportFailure[]>([]);
const importSourceRowCount = ref(0);
const importCompleted = ref(false);
const importSuccessCount = ref(0);
const revealTarget = ref<V2Account | null>(null);
const revealDialogVisible = ref(false);
const revealing = ref(false);
let loadSequence = 0;

const query = reactive({
  page: 1,
  pageSize: 20,
  keyword: '',
  countryOptionId: '',
  statusOptionId: '',
  supplierOptionId: '',
  recordStatus: '' as V2RecordStatus | '',
  sortBy: 'sortOrder' as
    | 'sortOrder'
    | 'appleId'
    | 'currentBalance'
    | 'balanceCostAmount'
    | 'purchaseCost'
    | 'recordStatus'
    | 'createdAt'
    | 'updatedAt',
  sortOrder: 'asc' as 'asc' | 'desc'
});

const form = reactive<AccountFormState>(emptyForm());
const revealForm = reactive({
  field: '' as V2AccountSecretField | '',
  reason: '',
  approvalId: '',
  value: ''
});

const canCreate = computed(() => hasUserPermission(authStore.user, 'apple.account.create'));
const canUpdate = computed(() => hasUserPermission(authStore.user, 'apple.account.update'));
const canDelete = computed(() => hasUserPermission(authStore.user, 'apple.account.delete'));
const canImport = computed(() => hasUserPermission(authStore.user, 'apple.account.import'));
const canAdjustBalance = computed(() => hasUserPermission(authStore.user, 'apple.balance.adjust'));
const canRevealAppleId = computed(() =>
  hasUserPermission(authStore.user, 'apple.account.view_full')
);
const canRevealPassword = computed(() =>
  hasUserPermission(authStore.user, 'apple.secret.view_password')
);
const canRevealPhone = computed(() => hasUserPermission(authStore.user, 'apple.secret.view_phone'));
const canRevealSecurity = computed(() =>
  hasUserPermission(authStore.user, 'apple.secret.view_security')
);
const revealFieldOptions = computed<Array<{ value: V2AccountSecretField; label: string }>>(() => {
  const target = revealTarget.value;
  if (!target) return [];
  return [
    canRevealAppleId.value ? { value: 'appleId' as const, label: 'ID 账号' } : null,
    target.hasPassword && canRevealPassword.value
      ? { value: 'password' as const, label: 'ID 密码' }
      : null,
    target.hasPhone && canRevealPhone.value ? { value: 'phone' as const, label: '手机号码' } : null,
    target.hasSecurityInfo && canRevealSecurity.value
      ? { value: 'securityInfo' as const, label: '密保资料' }
      : null
  ].filter((option): option is { value: V2AccountSecretField; label: string } => Boolean(option));
});
const formStatusOptions = computed(() =>
  [...statusOptions.value].sort((left, right) => {
    if (left.code === right.code) return 0;
    if (left.code === 'normal') return -1;
    if (right.code === 'normal') return 1;
    return 0;
  })
);
const balanceInputError = computed(() =>
  isNonNegativeDecimal(form.currentBalance) ? '' : '请输入最多 4 位小数的非负金额'
);
const balanceCostInputError = computed(() => {
  if (!isNonNegativeDecimal(form.balanceCostAmount)) {
    return '请输入最多 4 位小数的非负金额';
  }
  if (isZeroDecimal(form.currentBalance) && !isZeroDecimal(form.balanceCostAmount)) {
    return '余额为 0 时人民币成本也必须为 0';
  }
  return '';
});
const balanceChanged = computed(() => {
  if (!editingItem.value) return false;
  return (
    normalizeDecimalInput(form.currentBalance) !==
      normalizeDecimalInput(editingItem.value.currentBalance) ||
    normalizeDecimalInput(form.balanceCostAmount) !==
      normalizeDecimalInput(editingItem.value.balanceCostAmount)
  );
});
const formDisabled = computed(
  () =>
    (!editingItem.value && !form.appleId.trim()) ||
    !form.countryOptionId ||
    !form.statusOptionId ||
    Boolean(balanceInputError.value) ||
    Boolean(balanceCostInputError.value) ||
    (!editingItem.value &&
      !canAdjustBalance.value &&
      (!isZeroDecimal(form.currentBalance) || !isZeroDecimal(form.balanceCostAmount))) ||
    (Boolean(editingItem.value) &&
      balanceChanged.value &&
      (!canAdjustBalance.value || form.balanceAdjustmentReason.trim().length < 2))
);

function emptyForm(): AccountFormState {
  return {
    appleId: '',
    password: '',
    phone: '',
    securityInfo: '',
    countryOptionId: '',
    statusOptionId: '',
    supplierOptionId: '',
    currentBalance: '0',
    balanceCostAmount: '0',
    balanceAdjustmentReason: '',
    purchaseCost: 0,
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
    const result = await idBusinessV2AccountsApi.bootstrap({
      ...query,
      keyword: query.keyword.trim() || undefined,
      countryOptionId: query.countryOptionId || undefined,
      statusOptionId: query.statusOptionId || undefined,
      supplierOptionId: query.supplierOptionId || undefined,
      recordStatus: query.recordStatus || undefined
    });
    if (requestSequence !== loadSequence) return;
    items.value = result.list.items;
    total.value = result.list.total;
    countryOptions.value = result.options.countries;
    statusOptions.value = result.options.statuses;
    supplierOptions.value = result.options.suppliers;
  } catch (error) {
    if (requestSequence !== loadSequence) return;
    listError.value = getApiErrorMessage(error);
  } finally {
    if (requestSequence === loadSequence) loading.value = false;
  }
  if (listError.value) throw new Error(listError.value);
}

async function loadAccounts() {
  const requestSequence = ++loadSequence;
  loading.value = true;
  listError.value = '';
  try {
    const result = await idBusinessV2AccountsApi.list({
      ...query,
      keyword: query.keyword.trim() || undefined,
      countryOptionId: query.countryOptionId || undefined,
      statusOptionId: query.statusOptionId || undefined,
      supplierOptionId: query.supplierOptionId || undefined,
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
  void loadAccounts();
}

function handleFilterChange() {
  query.page = 1;
  void loadAccounts();
}

function handlePageSizeChange() {
  query.page = 1;
  void loadAccounts();
}

function handleSortChange(sort: { prop?: string; order?: 'ascending' | 'descending' | null }) {
  const supported = [
    'sortOrder',
    'appleId',
    'currentBalance',
    'balanceCostAmount',
    'purchaseCost',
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
  void loadAccounts();
}

function downloadImportTemplate() {
  exportRowsToCsv<Record<string, string>>(
    'ID录入导入模板',
    ACCOUNT_IMPORT_HEADERS.map((header) => ({
      header,
      value: () => ''
    })),
    []
  );
  ElMessage.success('ID 导入模板已导出');
}

function selectImportFile() {
  importFileInput.value?.click();
}

async function handleImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.csv')) {
    ElMessage.error('请选择 CSV 文件');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage.error('CSV 文件不能超过 5MB');
    return;
  }

  try {
    prepareImportFile(file.name, parseCsv(await file.text()));
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : 'CSV 文件读取失败');
  }
}

function prepareImportFile(filename: string, csvRows: string[][]) {
  if (!csvRows.length) {
    throw new Error('CSV 文件不能为空');
  }

  const headers = csvRows[0]!.map((header) => header.trim());
  const duplicateHeader = headers.find(
    (header, index) => header && headers.indexOf(header) !== index
  );
  if (duplicateHeader) {
    throw new Error(`CSV 表头重复：${duplicateHeader}`);
  }
  for (const requiredHeader of ['ID账号', 'ID状态']) {
    if (!headers.includes(requiredHeader)) {
      throw new Error(`CSV 缺少必填表头：${requiredHeader}`);
    }
  }
  const countryHeader = resolveAccountCountryCsvHeader(headers);
  if (!countryHeader) {
    throw new Error('CSV 缺少必填表头：国家');
  }

  const sourceRows = csvRows.slice(1).filter((row) => row.some((cell) => cell.trim()));
  if (!sourceRows.length) {
    throw new Error('CSV 文件没有可导入的数据');
  }
  if (sourceRows.length > 500) {
    throw new Error('单次最多导入 500 条 ID 资料，请拆分文件');
  }

  const preparedRows: ImportV2AccountRowInput[] = [];
  const failures: AccountImportFailure[] = [];
  const seenAppleIds = new Set<string>();

  sourceRows.forEach((row, index) => {
    const rowNumber = index + 2;
    const value = (header: string) => row[headers.indexOf(header)]?.trim() ?? '';

    try {
      const appleId = value('ID账号').toLocaleLowerCase('en-US');
      if (!appleId) throw new Error('ID账号不能为空');
      if (seenAppleIds.has(appleId)) throw new Error('本次导入文件内 ID账号重复');
      seenAppleIds.add(appleId);

      preparedRows.push({
        rowNumber,
        appleId,
        password: value('ID密码') || null,
        phone: value('手机号码') || null,
        securityInfo: value('密保') || null,
        countryOptionId: resolveRequiredImportOption(
          value(countryHeader),
          countryOptions.value,
          '国家'
        ),
        statusOptionId: resolveRequiredImportOption(value('ID状态'), statusOptions.value, 'ID状态'),
        supplierOptionId: resolveOptionalImportOption(
          value('ID供应商'),
          supplierOptions.value,
          'ID供应商'
        ),
        currentBalance: parseImportDecimal(value('余额'), '余额'),
        balanceCostAmount: parseImportDecimal(value('人民币成本'), '人民币成本'),
        purchaseCost: parseImportDecimal(value('ID购买成本'), 'ID购买成本'),
        sortOrder: parseImportSortOrder(value('排序')),
        recordStatus: parseImportRecordStatus(value('资料状态')),
        remark: value('备注') || null
      });
    } catch (error) {
      failures.push({
        rowNumber,
        reason: error instanceof Error ? error.message : '数据格式无效'
      });
    }
  });

  importFilename.value = filename;
  importSourceRowCount.value = sourceRows.length;
  importRows.value = preparedRows;
  importFailures.value = failures;
  importCompleted.value = false;
  importSuccessCount.value = 0;
  importDialogVisible.value = true;
}

function findImportOption(rawValue: string, options: V2OptionSelector[]) {
  const normalized = rawValue.trim().toLocaleLowerCase('zh-CN');
  if (!normalized) return null;
  return (
    options.find(
      (item) =>
        item.id.toLocaleLowerCase('en-US') === normalized ||
        item.code.toLocaleLowerCase('en-US') === normalized ||
        item.name.toLocaleLowerCase('zh-CN') === normalized
    ) ?? null
  );
}

function resolveRequiredImportOption(rawValue: string, options: V2OptionSelector[], label: string) {
  if (!rawValue.trim()) throw new Error(`${label}不能为空`);
  const option = findImportOption(rawValue, options);
  if (!option) throw new Error(`${label}“${rawValue}”不存在或已停用`);
  return option.id;
}

function resolveOptionalImportOption(rawValue: string, options: V2OptionSelector[], label: string) {
  if (!rawValue.trim()) return null;
  return resolveRequiredImportOption(rawValue, options, label);
}

function parseImportDecimal(rawValue: string, label: string) {
  const value = rawValue || '0';
  if (!/^\d+(\.\d{1,4})?$/.test(value)) {
    throw new Error(`${label}必须是最多 4 位小数的非负数字`);
  }
  return value;
}

function parseImportSortOrder(rawValue: string) {
  if (!rawValue) return 0;
  const value = Number(rawValue);
  if (!Number.isInteger(value) || value < 0 || value > 99999) {
    throw new Error('排序必须是 0 到 99999 的整数');
  }
  return value;
}

function parseImportRecordStatus(rawValue: string): V2RecordStatus {
  const value = rawValue.trim().toLocaleLowerCase('zh-CN');
  if (!value || value === '启用' || value === 'active') return 'active';
  if (value === '停用' || value === 'disabled') return 'disabled';
  throw new Error('资料状态只能填写“启用”或“停用”');
}

async function confirmImport() {
  if (!importRows.value.length) return;
  importing.value = true;
  try {
    const result = await idBusinessV2AccountsApi.importRows(importRows.value);
    importSuccessCount.value = result.successCount;
    importFailures.value = [...importFailures.value, ...result.failures];
    importRows.value = [];
    importCompleted.value = true;
    if (result.successCount) {
      await loadAccounts();
    }
    if (importFailures.value.length) {
      ElMessage.warning(
        `导入完成：成功 ${result.successCount} 条，失败 ${importFailures.value.length} 条`
      );
    } else {
      ElMessage.success(`成功导入 ${result.successCount} 条 ID 资料`);
    }
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    importing.value = false;
  }
}

async function exportAccounts() {
  exporting.value = true;
  try {
    const result = await idBusinessV2AccountsApi.exportRows({
      keyword: query.keyword.trim() || undefined,
      countryOptionId: query.countryOptionId || undefined,
      statusOptionId: query.statusOptionId || undefined,
      supplierOptionId: query.supplierOptionId || undefined,
      recordStatus: query.recordStatus || undefined,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder
    });
    if (!result.items.length) {
      ElMessage.warning('当前筛选条件下没有可导出的 ID 资料');
      return;
    }

    exportRowsToCsv(
      'ID资料',
      [
        { header: 'ID账号（脱敏）', value: (row) => row.appleIdMasked },
        { header: 'ID密码', value: (row) => (row.hasPassword ? '已保存' : '') },
        { header: '手机号码（脱敏）', value: (row) => row.maskedPhone ?? '' },
        { header: '密保', value: (row) => (row.hasSecurityInfo ? '已保存' : '') },
        { header: '国家', value: (row) => row.country.name },
        { header: 'ID状态', value: (row) => row.status.name },
        { header: 'ID供应商', value: (row) => row.supplier?.name ?? '' },
        { header: '余额', value: (row) => row.currentBalance },
        { header: '人民币成本', value: (row) => row.balanceCostAmount },
        { header: 'ID购买成本', value: (row) => row.purchaseCost },
        { header: '排序', value: (row) => row.sortOrder },
        {
          header: '资料状态',
          value: (row) => (row.recordStatus === 'active' ? '启用' : '停用')
        },
        { header: '备注', value: (row) => row.remark ?? '' },
        { header: '创建时间', value: (row) => formatDate(row.createdAt) },
        { header: '更新时间', value: (row) => formatDate(row.updatedAt) }
      ],
      result.items
    );
    ElMessage.success(`已导出 ${result.total} 条脱敏 ID 资料`);
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    exporting.value = false;
  }
}

function openCreate() {
  editingItem.value = null;
  const normalStatus = statusOptions.value.find((option) => option.code === 'normal');
  Object.assign(form, emptyForm(), {
    countryOptionId: countryOptions.value[0]?.id ?? '',
    statusOptionId: normalStatus?.id ?? ''
  });
  if (!normalStatus) {
    ElMessage.error('系统缺少“正常”ID 状态，请先在选项设置中恢复');
  }
  drawerVisible.value = true;
}

function openEdit(item: V2Account) {
  editingItem.value = item;
  Object.assign(form, {
    appleId: '',
    password: '',
    phone: '',
    securityInfo: '',
    countryOptionId: item.countryOptionId,
    statusOptionId: item.statusOptionId,
    supplierOptionId: item.supplierOptionId ?? '',
    currentBalance: item.currentBalance,
    balanceCostAmount: item.balanceCostAmount,
    balanceAdjustmentReason: '',
    purchaseCost: Number(item.purchaseCost),
    sortOrder: item.sortOrder,
    active: item.recordStatus === 'active',
    remark: item.remark ?? ''
  });
  drawerVisible.value = true;
}

async function submitForm() {
  if (formDisabled.value) return;
  const commonPayload = {
    countryOptionId: form.countryOptionId,
    statusOptionId: form.statusOptionId,
    supplierOptionId: form.supplierOptionId || null,
    purchaseCost: form.purchaseCost,
    sortOrder: form.sortOrder,
    recordStatus: (form.active ? 'active' : 'disabled') as V2RecordStatus,
    remark: form.remark.trim() || null
  };

  saving.value = true;
  try {
    if (editingItem.value) {
      const payload: UpdateV2AccountInput = { ...commonPayload };
      if (form.appleId.trim()) payload.appleId = form.appleId.trim();
      if (form.password.trim()) payload.password = form.password.trim();
      if (form.phone.trim()) payload.phone = form.phone.trim();
      if (form.securityInfo.trim()) payload.securityInfo = form.securityInfo.trim();
      if (balanceChanged.value) {
        payload.currentBalance = normalizeDecimalInput(form.currentBalance);
        payload.balanceCostAmount = normalizeDecimalInput(form.balanceCostAmount);
        payload.expectedCurrentBalance = editingItem.value.currentBalance;
        payload.expectedBalanceCostAmount = editingItem.value.balanceCostAmount;
        payload.balanceAdjustmentReason = form.balanceAdjustmentReason.trim();
        payload.balanceAdjustmentIdempotencyKey = `account-adjustment-${globalThis.crypto.randomUUID()}`;
      }
      await idBusinessV2AccountsApi.update(editingItem.value.id, payload);
      ElMessage.success('ID 资料已更新');
    } else {
      const payload: CreateV2AccountInput = {
        ...commonPayload,
        appleId: form.appleId.trim(),
        password: form.password.trim() || null,
        phone: form.phone.trim() || null,
        securityInfo: form.securityInfo.trim() || null,
        currentBalance: normalizeDecimalInput(form.currentBalance),
        balanceCostAmount: normalizeDecimalInput(form.balanceCostAmount)
      };
      await idBusinessV2AccountsApi.create(payload);
      ElMessage.success('ID 资料已新增');
    }
    drawerVisible.value = false;
    await loadAccounts();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    saving.value = false;
  }
}

function openReveal(item: V2Account, field: V2AccountSecretField) {
  revealTarget.value = item;
  Object.assign(revealForm, {
    field,
    reason: '',
    approvalId: '',
    value: ''
  });
  revealDialogVisible.value = true;
}

async function revealSecret() {
  if (!revealTarget.value || !revealForm.field || !revealForm.reason.trim()) return;
  revealing.value = true;
  try {
    const result = await idBusinessV2AccountsApi.revealSecret(
      revealTarget.value.id,
      revealForm.field,
      {
        reason: revealForm.reason.trim(),
        approvalId: revealForm.approvalId.trim() || null
      }
    );
    revealForm.value = result.value;
    ElMessage.success('完整资料已显示，并已写入敏感访问日志');
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    revealing.value = false;
  }
}

async function toggleStatus(item: V2Account) {
  try {
    await idBusinessV2AccountsApi.update(item.id, {
      recordStatus: item.recordStatus === 'active' ? 'disabled' : 'active'
    });
    ElMessage.success(item.recordStatus === 'active' ? 'ID 资料已停用' : 'ID 资料已启用');
    await loadAccounts();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  }
}

function openDelete(item: V2Account) {
  deletingItem.value = item;
  deleteDialogVisible.value = true;
}

async function confirmDelete() {
  if (!deletingItem.value) return;
  deleting.value = true;
  try {
    await idBusinessV2AccountsApi.remove(deletingItem.value.id);
    ElMessage.success('ID 资料已删除');
    deleteDialogVisible.value = false;
    deletingItem.value = null;
    await loadAccounts();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
  } finally {
    deleting.value = false;
  }
}

function isNonNegativeDecimal(value: unknown) {
  const normalized = String(value ?? '').trim();
  return /^\d+(\.\d{1,4})?$/.test(normalized);
}

function normalizeDecimalInput(value: unknown) {
  const normalized = String(value ?? '').trim();
  if (!normalized) return '0';
  const [integerPart = '0', fractionalPart = ''] = normalized.split('.');
  const integer = integerPart.replace(/^0+(?=\d)/, '') || '0';
  const fractional = fractionalPart.replace(/0+$/, '');
  return fractional ? `${integer}.${fractional}` : integer;
}

function isZeroDecimal(value: unknown) {
  return normalizeDecimalInput(value) === '0';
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

const { hasLoadedOnce, isInitialLoading } = useV2ActivationRefresh({
  scope: 'accounts',
  tier: 'critical',
  load: loadInitialData
});
</script>
