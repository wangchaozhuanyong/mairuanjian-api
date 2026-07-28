<template>
  <section class="v2-records-page">
    <header class="v2-module-header">
      <div>
        <p>业务数据 / 订单管理</p>
        <h1>订单管理</h1>
      </div>
      <div class="v2-records-header-status">
        <el-tag type="success" effect="plain">真实数据</el-tag>
        <span>{{ total }} 条</span>
      </div>
    </header>

    <section class="v2-records-toolbar v2-orders-toolbar" aria-label="订单筛选">
      <el-input
        v-model="query.keyword"
        clearable
        placeholder="订单号、客户、平台订单号、账号"
        aria-label="搜索订单"
        @keyup.enter="handleSearch"
        @clear="handleSearch"
      />
      <el-select
        v-model="query.status"
        clearable
        placeholder="全部状态"
        aria-label="筛选订单状态"
        @change="handleFilterChange"
      >
        <el-option
          v-for="option in statusOptions"
          :key="option.value"
          :label="option.label"
          :value="option.value"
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
          v-for="option in serviceOptions"
          :key="option.id"
          :label="selectorLabel(option)"
          :value="option.id"
        />
      </el-select>
      <el-select
        v-model="query.settlementPlatformOptionId"
        clearable
        filterable
        placeholder="全部结算平台"
        aria-label="筛选结算平台"
        @change="handleFilterChange"
      >
        <el-option
          v-for="option in settlementOptions"
          :key="option.id"
          :label="option.name"
          :value="option.id"
        />
      </el-select>
      <el-date-picker
        v-model="openedRange"
        type="daterange"
        value-format="YYYY-MM-DD"
        range-separator="至"
        start-placeholder="开通开始"
        end-placeholder="开通结束"
        aria-label="筛选开通日期"
        @change="handleFilterChange"
      />
      <div class="v2-records-toolbar__actions">
        <AppButton icon-only title="搜索" @click="handleSearch">
          <el-icon><Search /></el-icon>
        </AppButton>
        <AppButton icon-only title="刷新" :loading="loading" @click="loadOrders">
          <el-icon><Refresh /></el-icon>
        </AppButton>
      </div>
    </section>

    <el-alert
      v-if="listError && hasLoadedOnce"
      type="error"
      :title="listError"
      show-icon
      :closable="false"
    />

    <V2PageState v-if="isInitialLoading && !items.length" state="loading" title="正在加载订单" />
    <V2PageState
      v-else-if="listError && !items.length && !hasLoadedOnce"
      state="error"
      title="订单加载失败"
      :message="listError"
    >
      <AppButton variant="primary" @click="loadOrders">重新加载</AppButton>
    </V2PageState>

    <section v-else class="v2-records-list">
      <el-table
        :aria-busy="loading"
        class="v2-records-table"
        :data="items"
        row-key="id"
        :default-sort="{ prop: 'openedAt', order: 'descending' }"
        @sort-change="handleSortChange"
      >
        <template #empty>
          <div class="v2-records-empty">
            <strong>暂无订单</strong>
            <span>当前筛选条件下没有数据</span>
          </div>
        </template>

        <el-table-column prop="orderNo" label="订单号" width="176" fixed="left" sortable="custom">
          <template #default="{ row }">
            <strong class="v2-order-number">{{ row.orderNo }}</strong>
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" label="订单时间" min-width="165" sortable="custom">
          <template #default="{ row }">
            <span class="v2-order-date">{{ formatDate(row.createdAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="客户名称" min-width="140">
          <template #default="{ row }">{{ row.customer.name }}</template>
        </el-table-column>
        <el-table-column label="业务名称" min-width="150">
          <template #default="{ row }">{{ row.service.name }}</template>
        </el-table-column>
        <el-table-column label="使用 ID" min-width="190">
          <template #default="{ row }">{{ row.account?.appleIdMasked || '-' }}</template>
        </el-table-column>
        <el-table-column label="客户网站账号" min-width="175">
          <template #default="{ row }">{{ row.maskedWebsiteAccount || '-' }}</template>
        </el-table-column>
        <el-table-column label="结算平台" min-width="120">
          <template #default="{ row }">{{ row.settlementPlatform?.name || '-' }}</template>
        </el-table-column>
        <el-table-column prop="platformOrderNo" label="平台订单号" min-width="165">
          <template #default="{ row }">{{ row.platformOrderNo || '-' }}</template>
        </el-table-column>
        <el-table-column prop="receivedAmount" label="实收金额" min-width="118" sortable="custom">
          <template #default="{ row }">
            <span class="v2-order-money">{{ formatDecimal(row.receivedAmount) }}</span>
          </template>
        </el-table-column>
        <el-table-column
          prop="platformFeeAmount"
          label="平台手续费"
          min-width="128"
          sortable="custom"
        >
          <template #default="{ row }">
            <span class="v2-order-money">{{ formatDecimal(row.platformFeeAmount) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="accountCostAmount" label="ID 成本" min-width="110" sortable="custom">
          <template #default="{ row }">
            <span class="v2-order-money">{{ formatDecimal(row.accountCostAmount) }}</span>
          </template>
        </el-table-column>
        <el-table-column
          prop="balanceCostAmount"
          label="余额成本"
          min-width="118"
          sortable="custom"
        >
          <template #default="{ row }">
            <span class="v2-order-money">{{ formatDecimal(row.balanceCostAmount) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="refundCostAmount" label="退款成本" min-width="118" sortable="custom">
          <template #default="{ row }">
            <span class="v2-order-money">{{ formatNullableDecimal(row.refundCostAmount) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="profitAmount" label="利润" min-width="110" sortable="custom">
          <template #default="{ row }">
            <span :class="profitClass(row.profitAmount)">
              {{ formatNullableDecimal(row.profitAmount) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="balanceAmount" label="消耗余额" min-width="118" sortable="custom">
          <template #default="{ row }">
            <span class="v2-order-money">{{ formatDecimal(row.balanceAmount) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="openedAt" label="开通时间" min-width="165" sortable="custom">
          <template #default="{ row }">
            <span class="v2-order-date">{{ formatDate(row.openedAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="dueAt" label="到期时间" min-width="165" sortable="custom">
          <template #default="{ row }">
            <span class="v2-order-date">{{ formatDate(row.dueAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="remark" label="备注" min-width="170" show-overflow-tooltip>
          <template #default="{ row }">{{ row.remark || '-' }}</template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="108" sortable="custom">
          <template #default="{ row }">
            <el-tag :type="statusMeta(row.status).type" effect="plain">
              {{ statusMeta(row.status).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="212" fixed="right">
          <template #default="{ row }">
            <div class="v2-order-row-actions">
              <AppButton
                v-if="canConsumeOrders && row.operations.canConsume"
                size="small"
                variant="primary"
                :loading="consumingOrderId === row.id"
                @click="consumeOrderBalance(row)"
              >
                <el-icon><Coin /></el-icon>
                扣减
              </AppButton>
              <AppButton
                v-if="canUpdateOrders && row.operations.canComplete"
                size="small"
                variant="primary"
                :loading="completingOrderId === row.id"
                @click="completeOrder(row)"
              >
                <el-icon><CircleCheck /></el-icon>
                确认开通
              </AppButton>
              <AppButton size="small" variant="ghost" @click="openDetail(row)">
                <el-icon><View /></el-icon>
                详情
              </AppButton>
              <AppButton
                v-if="canUpdateOrders && row.operations.canEdit"
                size="small"
                variant="ghost"
                icon-only
                title="修改订单"
                @click="openEdit(row)"
              >
                <el-icon><Edit /></el-icon>
              </AppButton>
              <el-dropdown
                v-if="hasLifecycleActions(row)"
                trigger="click"
                @command="handleLifecycleCommand($event, row)"
              >
                <AppButton
                  size="small"
                  variant="ghost"
                  icon-only
                  title="更多订单操作"
                  :loading="lifecycleBusyOrderId === row.id"
                >
                  <el-icon><MoreFilled /></el-icon>
                </AppButton>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-if="canUpdateOrders && row.operations.canRefund"
                      command="refund"
                    >
                      退款
                    </el-dropdown-item>
                    <el-dropdown-item
                      v-if="canUpdateOrders && row.operations.canCancel"
                      command="cancel"
                    >
                      取消订单
                    </el-dropdown-item>
                    <el-dropdown-item
                      v-if="canDeleteOrders && row.operations.canDelete"
                      command="delete"
                      divided
                      class="v2-order-action-danger"
                    >
                      删除记录
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <div class="v2-records-mobile-list">
        <article v-for="item in items" :key="item.id" class="v2-records-mobile-item">
          <header>
            <div>
              <strong>{{ item.orderNo }}</strong>
              <span>{{ item.customer.name }} / {{ item.service.name }}</span>
            </div>
            <el-tag :type="statusMeta(item.status).type" effect="plain">
              {{ statusMeta(item.status).label }}
            </el-tag>
          </header>
          <dl>
            <div>
              <dt>使用 ID</dt>
              <dd>{{ item.account?.appleIdMasked || '-' }}</dd>
            </div>
            <div>
              <dt>结算平台</dt>
              <dd>{{ item.settlementPlatform?.name || '-' }}</dd>
            </div>
            <div>
              <dt>实收金额</dt>
              <dd>{{ formatDecimal(item.receivedAmount) }}</dd>
            </div>
            <div>
              <dt>利润</dt>
              <dd :class="profitClass(item.profitAmount)">
                {{ formatNullableDecimal(item.profitAmount) }}
              </dd>
            </div>
            <div>
              <dt>订单时间</dt>
              <dd>{{ formatDate(item.createdAt) }}</dd>
            </div>
            <div>
              <dt>开通时间</dt>
              <dd>{{ formatDate(item.openedAt) }}</dd>
            </div>
            <div>
              <dt>到期时间</dt>
              <dd>{{ formatDate(item.dueAt) }}</dd>
            </div>
          </dl>
          <footer>
            <span>{{ item.maskedWebsiteAccount || '未填写网站账号' }}</span>
            <div class="v2-order-row-actions">
              <AppButton
                v-if="canConsumeOrders && item.operations.canConsume"
                size="small"
                variant="primary"
                :loading="consumingOrderId === item.id"
                @click="consumeOrderBalance(item)"
              >
                <el-icon><Coin /></el-icon>
                扣减余额
              </AppButton>
              <AppButton
                v-if="canUpdateOrders && item.operations.canComplete"
                size="small"
                variant="primary"
                :loading="completingOrderId === item.id"
                @click="completeOrder(item)"
              >
                <el-icon><CircleCheck /></el-icon>
                确认开通
              </AppButton>
              <AppButton size="small" variant="ghost" @click="openDetail(item)">查看详情</AppButton>
              <AppButton
                v-if="canUpdateOrders && item.operations.canEdit"
                size="small"
                variant="ghost"
                @click="openEdit(item)"
              >
                修改
              </AppButton>
              <el-dropdown
                v-if="hasLifecycleActions(item)"
                trigger="click"
                @command="handleLifecycleCommand($event, item)"
              >
                <AppButton size="small" variant="soft" :loading="lifecycleBusyOrderId === item.id">
                  更多
                </AppButton>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-if="canUpdateOrders && item.operations.canRefund"
                      command="refund"
                    >
                      退款
                    </el-dropdown-item>
                    <el-dropdown-item
                      v-if="canUpdateOrders && item.operations.canCancel"
                      command="cancel"
                    >
                      取消订单
                    </el-dropdown-item>
                    <el-dropdown-item
                      v-if="canDeleteOrders && item.operations.canDelete"
                      command="delete"
                      divided
                      class="v2-order-action-danger"
                    >
                      删除记录
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </footer>
        </article>
        <div v-if="!items.length" class="v2-records-empty">
          <strong>暂无订单</strong>
          <span>当前筛选条件下没有数据</span>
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
          @current-change="loadOrders"
          @size-change="handlePageSizeChange"
        />
      </footer>
    </section>

    <el-drawer v-model="detailVisible" title="订单详情" size="min(680px, 94vw)">
      <V2PageState v-if="detailLoading" state="loading" title="正在加载订单详情" />
      <V2PageState
        v-else-if="detailError"
        state="error"
        title="订单详情加载失败"
        :message="detailError"
      />
      <div v-else-if="detail" class="v2-order-detail">
        <section>
          <h3>订单资料</h3>
          <dl>
            <div>
              <dt>订单号</dt>
              <dd>{{ detail.orderNo }}</dd>
            </div>
            <div>
              <dt>状态</dt>
              <dd>{{ statusMeta(detail.status).label }}</dd>
            </div>
            <div>
              <dt>客户</dt>
              <dd>{{ detail.customer.name }}</dd>
            </div>
            <div>
              <dt>业务</dt>
              <dd>{{ detail.service.name }}</dd>
            </div>
            <div>
              <dt>使用 ID</dt>
              <dd>{{ detail.account?.appleIdMasked || '-' }}</dd>
            </div>
            <div>
              <dt>国家</dt>
              <dd>{{ detail.account?.country.name || '-' }}</dd>
            </div>
            <div>
              <dt>网站账号</dt>
              <dd>{{ detail.maskedWebsiteAccount || '-' }}</dd>
            </div>
            <div>
              <dt>结算平台</dt>
              <dd>{{ detail.settlementPlatform?.name || '-' }}</dd>
            </div>
            <div>
              <dt>平台订单号</dt>
              <dd>{{ detail.platformOrderNo || '-' }}</dd>
            </div>
          </dl>
        </section>
        <section>
          <h3>金额与成本</h3>
          <dl>
            <div>
              <dt>实收金额</dt>
              <dd>{{ formatDecimal(detail.receivedAmount) }}</dd>
            </div>
            <div>
              <dt>平台手续费</dt>
              <dd>{{ formatDecimal(detail.platformFeeAmount) }}</dd>
            </div>
            <div title="ID 购买成本快照，不在每笔订阅订单中重复计入利润">
              <dt>ID 成本快照</dt>
              <dd>{{ formatDecimal(detail.accountCostAmount) }}</dd>
            </div>
            <div>
              <dt>消耗余额</dt>
              <dd>{{ formatDecimal(detail.balanceAmount) }}</dd>
            </div>
            <div>
              <dt>余额成本</dt>
              <dd>{{ formatDecimal(detail.balanceCostAmount) }}</dd>
            </div>
            <div>
              <dt>退款成本</dt>
              <dd>{{ formatNullableDecimal(detail.refundCostAmount) }}</dd>
            </div>
            <div>
              <dt>利润</dt>
              <dd :class="profitClass(detail.profitAmount)">
                {{ formatNullableDecimal(detail.profitAmount) }}
              </dd>
            </div>
          </dl>
        </section>
        <section>
          <h3>时间与备注</h3>
          <dl>
            <div>
              <dt>开通时间</dt>
              <dd>{{ formatDate(detail.openedAt) }}</dd>
            </div>
            <div>
              <dt>到期时间</dt>
              <dd>{{ formatDate(detail.dueAt) }}</dd>
            </div>
            <div>
              <dt>状态时间</dt>
              <dd>{{ formatDate(detail.statusChangedAt) }}</dd>
            </div>
            <div>
              <dt>订单时间</dt>
              <dd>{{ formatDate(detail.createdAt) }}</dd>
            </div>
            <div>
              <dt>更新时间</dt>
              <dd>{{ formatDate(detail.updatedAt) }}</dd>
            </div>
            <div>
              <dt>备注</dt>
              <dd>{{ detail.remark || '-' }}</dd>
            </div>
          </dl>
        </section>
        <section v-if="detail.activeLock">
          <h3>ID 锁定证据</h3>
          <dl>
            <div>
              <dt>锁定范围</dt>
              <dd>{{ lockScopeLabel(detail.activeLock.lockScope) }}</dd>
            </div>
            <div>
              <dt>锁定时间</dt>
              <dd>{{ formatDate(detail.activeLock.lockedAt) }}</dd>
            </div>
            <div>
              <dt>锁定到期</dt>
              <dd>{{ formatDate(detail.activeLock.expiresAt) }}</dd>
            </div>
            <div>
              <dt>锁定原因</dt>
              <dd>{{ detail.activeLock.reason || '-' }}</dd>
            </div>
          </dl>
        </section>
        <footer class="v2-order-detail-actions">
          <AppButton
            v-if="canConsumeOrders && detail.operations.canConsume"
            variant="primary"
            :loading="consumingOrderId === detail.id"
            @click="consumeOrderBalance(detail)"
          >
            <el-icon><Coin /></el-icon>
            扣减余额
          </AppButton>
          <AppButton
            v-if="canUpdateOrders && detail.operations.canComplete"
            variant="primary"
            :loading="completingOrderId === detail.id"
            @click="completeOrder(detail)"
          >
            <el-icon><CircleCheck /></el-icon>
            确认开通
          </AppButton>
          <AppButton
            v-if="canUpdateOrders && detail.operations.canEdit"
            variant="ghost"
            @click="openEdit(detail)"
          >
            <el-icon><Edit /></el-icon>
            修改
          </AppButton>
          <AppButton
            v-if="canUpdateOrders && detail.operations.canRefund"
            variant="ghost"
            @click="openRefund(detail)"
          >
            退款
          </AppButton>
          <AppButton
            v-if="canUpdateOrders && detail.operations.canCancel"
            variant="ghost"
            :loading="lifecycleBusyOrderId === detail.id"
            @click="cancelOrder(detail)"
          >
            取消订单
          </AppButton>
          <AppButton
            v-if="canDeleteOrders && detail.operations.canDelete"
            variant="danger"
            :loading="lifecycleBusyOrderId === detail.id"
            @click="deleteOrder(detail)"
          >
            删除记录
          </AppButton>
        </footer>
      </div>
    </el-drawer>

    <V2OrderEditDrawer
      v-model="editVisible"
      :order="editingOrder"
      :saving="editSaving"
      @submit="updateOrder"
    />

    <V2OrderRefundDialog
      v-model="refundVisible"
      :order="refundingOrder"
      :saving="refundSaving"
      @submit="refundOrder"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  CircleCheck,
  Coin,
  Edit,
  MoreFilled,
  Refresh,
  Search,
  View
} from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import { ElMessageBox } from 'element-plus/es/components/message-box/index.mjs';
import type { TagProps } from 'element-plus';
import AppButton from '@/components/ui/AppButton.vue';
import { getApiErrorMessage } from '@/api/client';
import { idBusinessV2OrdersApi } from '@/v2/api/orders';
import { useV2ActivationRefresh } from '@/v2/composables/useV2Query';
import V2OrderEditDrawer from '@/v2/components/V2OrderEditDrawer.vue';
import V2OrderRefundDialog from '@/v2/components/V2OrderRefundDialog.vue';
import V2PageState from '@/v2/components/V2PageState.vue';
import { useAuthStore } from '@/stores/auth';
import type { V2OptionSelector } from '@/v2/types/options';
import type {
  RefundV2OrderInput,
  UpdateV2OrderInput,
  V2Order,
  V2OrderListQuery,
  V2OrderStatus
} from '@/v2/types/orders';
import { hasUserPermission } from '@/utils/permissions';
import '@/v2/styles/records.css';
import '@/v2/styles/orders.css';

const statusOptions: Array<{
  value: V2OrderStatus;
  label: string;
  type: TagProps['type'];
}> = [
  { value: 'draft', label: '草稿', type: 'info' },
  { value: 'pending', label: '待处理', type: 'warning' },
  { value: 'waiting_external', label: '等待 Apple 执行', type: 'warning' },
  { value: 'processing', label: '处理中', type: 'primary' },
  { value: 'completed', label: '已完成', type: 'success' },
  { value: 'refunded', label: '已退款', type: 'warning' },
  { value: 'cancelled', label: '已取消', type: 'info' },
  { value: 'failed', label: '失败', type: 'danger' }
];

const authStore = useAuthStore();
const items = ref<V2Order[]>([]);
const total = ref(0);
const loading = ref(false);
const listError = ref('');
const serviceOptions = ref<V2OptionSelector[]>([]);
const settlementOptions = ref<V2OptionSelector[]>([]);
const openedRange = ref<[string, string] | []>([]);
const detailVisible = ref(false);
const detailLoading = ref(false);
const detailError = ref('');
const detail = ref<V2Order | null>(null);
const consumingOrderId = ref('');
const completingOrderId = ref('');
const editingOrder = ref<V2Order | null>(null);
const editVisible = ref(false);
const editSaving = ref(false);
const refundingOrder = ref<V2Order | null>(null);
const refundVisible = ref(false);
const refundSaving = ref(false);
const lifecycleBusyOrderId = ref('');
const consumptionKeys = new Map<string, string>();
const lifecycleKeys = new Map<string, string>();
let loadSequence = 0;
const canConsumeOrders = computed(() => hasUserPermission(authStore.user, 'apple.order.create'));
const canUpdateOrders = computed(() => hasUserPermission(authStore.user, 'apple.order.update'));
const canDeleteOrders = computed(() => hasUserPermission(authStore.user, 'apple.order.delete'));

const query = reactive({
  page: 1,
  pageSize: 20,
  keyword: '',
  serviceOptionId: '',
  settlementPlatformOptionId: '',
  status: '' as V2OrderStatus | '',
  sortBy: 'openedAt' as NonNullable<V2OrderListQuery['sortBy']>,
  sortOrder: 'desc' as 'asc' | 'desc'
});

async function loadInitialData() {
  const requestSequence = ++loadSequence;
  loading.value = true;
  listError.value = '';
  try {
    const result = await idBusinessV2OrdersApi.bootstrap({
      ...query,
      keyword: query.keyword.trim() || undefined,
      serviceOptionId: query.serviceOptionId || undefined,
      settlementPlatformOptionId: query.settlementPlatformOptionId || undefined,
      status: query.status || undefined,
      openedFrom: openedRange.value[0] || undefined,
      openedTo: openedRange.value[1] || undefined
    });
    if (requestSequence !== loadSequence) return;
    items.value = result.list.items;
    total.value = result.list.total;
    serviceOptions.value = result.options.services;
    settlementOptions.value = result.options.settlementPlatforms;
  } catch (error) {
    if (requestSequence !== loadSequence) return;
    listError.value = getApiErrorMessage(error);
  } finally {
    if (requestSequence === loadSequence) loading.value = false;
  }
  if (listError.value) throw new Error(listError.value);
}

async function loadOrders() {
  const requestSequence = ++loadSequence;
  loading.value = true;
  listError.value = '';
  try {
    const result = await idBusinessV2OrdersApi.list({
      ...query,
      keyword: query.keyword.trim() || undefined,
      serviceOptionId: query.serviceOptionId || undefined,
      settlementPlatformOptionId: query.settlementPlatformOptionId || undefined,
      status: query.status || undefined,
      openedFrom: openedRange.value[0] || undefined,
      openedTo: openedRange.value[1] || undefined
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
  void loadOrders();
}

function handleFilterChange() {
  query.page = 1;
  void loadOrders();
}

function handlePageSizeChange() {
  query.page = 1;
  void loadOrders();
}

function handleSortChange(sort: { prop?: string; order?: 'ascending' | 'descending' | null }) {
  const supported: Array<NonNullable<V2OrderListQuery['sortBy']>> = [
    'orderNo',
    'receivedAmount',
    'platformFeeAmount',
    'accountCostAmount',
    'balanceCostAmount',
    'refundCostAmount',
    'profitAmount',
    'balanceAmount',
    'status',
    'openedAt',
    'dueAt',
    'createdAt',
    'updatedAt'
  ];
  query.sortBy = supported.includes(sort.prop as NonNullable<V2OrderListQuery['sortBy']>)
    ? (sort.prop as NonNullable<V2OrderListQuery['sortBy']>)
    : 'openedAt';
  query.sortOrder = sort.order === 'ascending' ? 'asc' : 'desc';
  query.page = 1;
  void loadOrders();
}

async function openDetail(item: V2Order) {
  detailVisible.value = true;
  detailLoading.value = true;
  detailError.value = '';
  detail.value = null;
  try {
    detail.value = await idBusinessV2OrdersApi.get(item.id);
  } catch (error) {
    detailError.value = getApiErrorMessage(error);
  } finally {
    detailLoading.value = false;
  }
}

function openEdit(order: V2Order) {
  if (!canUpdateOrders.value || !order.operations.canEdit) return;
  editingOrder.value = order;
  editVisible.value = true;
}

async function updateOrder(payload: UpdateV2OrderInput) {
  const order = editingOrder.value;
  if (!order || !canUpdateOrders.value) return;

  editSaving.value = true;
  try {
    const updated = await idBusinessV2OrdersApi.update(order.id, payload);
    editVisible.value = false;
    editingOrder.value = updated;
    if (detail.value?.id === updated.id) detail.value = updated;
    ElMessage.success('订单已修改，金额、锁定和利润均由服务端重新核对');
    await loadOrders();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
    await loadOrders();
  } finally {
    editSaving.value = false;
  }
}

function openRefund(order: V2Order) {
  if (!canUpdateOrders.value || !order.operations.canRefund) return;
  refundingOrder.value = order;
  refundVisible.value = true;
}

async function refundOrder(payload: Omit<RefundV2OrderInput, 'idempotencyKey'>) {
  const order = refundingOrder.value;
  if (!order || !canUpdateOrders.value) return;

  if (payload.restoreBalance) {
    try {
      await ElMessageBox.confirm(
        '该操作会真实增加 ID 余额并写入原消费的反向流水。只有确认业务没有开通时才能继续。',
        `确认恢复订单 ${order.orderNo} 的余额`,
        {
          type: 'warning',
          confirmButtonText: '确认恢复并退款',
          cancelButtonText: '返回核对'
        }
      );
    } catch {
      return;
    }
  }

  refundSaving.value = true;
  const keyName = `refund:${order.id}`;
  try {
    const result = await idBusinessV2OrdersApi.refund(order.id, {
      ...payload,
      idempotencyKey: getLifecycleKey('refund', order.id)
    });
    lifecycleKeys.delete(keyName);
    refundVisible.value = false;
    refundingOrder.value = result.order;
    if (detail.value?.id === order.id) detail.value = result.order;
    ElMessage.success(
      result.idempotentReplay
        ? '已恢复原退款处理结果'
        : result.balanceRestored
          ? '退款已记录，原消费余额已按反向流水恢复'
          : '退款已记录，Apple 余额保持不变'
    );
    await loadOrders();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
    await loadOrders();
  } finally {
    refundSaving.value = false;
  }
}

function hasLifecycleActions(order: V2Order) {
  return (
    (canUpdateOrders.value && (order.operations.canRefund || order.operations.canCancel)) ||
    (canDeleteOrders.value && order.operations.canDelete)
  );
}

function handleLifecycleCommand(command: unknown, order: V2Order) {
  if (command === 'refund') {
    openRefund(order);
  } else if (command === 'cancel') {
    void cancelOrder(order);
  } else if (command === 'delete') {
    void deleteOrder(order);
  }
}

async function cancelOrder(order: V2Order) {
  if (!canUpdateOrders.value || !order.operations.canCancel) return;
  const reason = await promptReason(
    '待处理订单会释放 ID 锁；已扣款但未开通的订单会按原流水精确恢复余额。',
    `取消订单 ${order.orderNo}`,
    '确认取消'
  );
  if (!reason) return;

  lifecycleBusyOrderId.value = order.id;
  const keyName = `cancel:${order.id}`;
  try {
    const result = await idBusinessV2OrdersApi.cancel(order.id, {
      reason,
      idempotencyKey: getLifecycleKey('cancel', order.id)
    });
    lifecycleKeys.delete(keyName);
    if (detail.value?.id === order.id) detail.value = result.order;
    ElMessage.success(
      result.idempotentReplay
        ? '已恢复原取消结果'
        : result.balanceRestored
          ? '订单已取消，原消费余额已恢复'
          : '订单已取消，ID 锁已释放'
    );
    await loadOrders();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
    await loadOrders();
  } finally {
    lifecycleBusyOrderId.value = '';
  }
}

async function deleteOrder(order: V2Order) {
  if (!canDeleteOrders.value || !order.operations.canDelete) return;
  const reason = await promptReason(
    '订单会从业务列表隐藏，但余额流水、退款证据和审计记录会完整保留。',
    `删除订单 ${order.orderNo}`,
    '确认删除'
  );
  if (!reason) return;

  lifecycleBusyOrderId.value = order.id;
  try {
    const result = await idBusinessV2OrdersApi.remove(order.id, { reason });
    if (detail.value?.id === order.id) {
      detailVisible.value = false;
      detail.value = null;
    }
    ElMessage.success(result.idempotentReplay ? '该订单已经删除' : '订单已软删除，账务证据已保留');
    await loadOrders();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
    await loadOrders();
  } finally {
    lifecycleBusyOrderId.value = '';
  }
}

async function promptReason(message: string, title: string, confirmButtonText: string) {
  try {
    const { value } = await ElMessageBox.prompt(message, title, {
      type: 'warning',
      inputType: 'textarea',
      inputPlaceholder: '请输入 2 至 500 个字符的操作原因',
      inputValidator: (input) => {
        const length = input.trim().length;
        return length >= 2 && length <= 500 ? true : '操作原因必须为 2 至 500 个字符';
      },
      confirmButtonText,
      cancelButtonText: '返回'
    });
    return value.trim();
  } catch (error) {
    if (error === 'cancel' || error === 'close') return null;
    ElMessage.error(getApiErrorMessage(error));
    return null;
  }
}

async function consumeOrderBalance(order: V2Order) {
  if (!canConsumeOrders.value || !order.operations.canConsume) return;
  try {
    await ElMessageBox.confirm(
      `将真实扣减 ${formatDecimal(order.balanceAmount)} 余额，并写入成本流水。确认继续？`,
      `扣减订单 ${order.orderNo}`,
      {
        type: 'warning',
        confirmButtonText: '确认扣减',
        cancelButtonText: '取消'
      }
    );
  } catch {
    return;
  }

  consumingOrderId.value = order.id;
  const idempotencyKey = getConsumptionKey(order.id);
  try {
    const result = await idBusinessV2OrdersApi.consumeBalance(order.id, {
      idempotencyKey
    });
    consumptionKeys.delete(order.id);
    ElMessage.success(
      result.idempotentReplay ? '已恢复原扣款流水结果' : '余额已真实扣减，利润已计算'
    );
    await loadOrders();
    if (detail.value?.id === order.id) {
      detail.value = result.order;
    }
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
    await loadOrders();
  } finally {
    consumingOrderId.value = '';
  }
}

async function completeOrder(order: V2Order) {
  if (!canUpdateOrders.value || !order.operations.canComplete) return;
  try {
    await ElMessageBox.confirm(
      '确认 Apple 官网业务已经真实开通。系统会核对原扣款流水，并在同一事务中生成开通记录和完成订单。',
      `确认订单 ${order.orderNo} 已开通`,
      {
        type: 'warning',
        confirmButtonText: '确认已真实开通',
        cancelButtonText: '返回核对'
      }
    );
  } catch {
    return;
  }

  completingOrderId.value = order.id;
  try {
    const result = await idBusinessV2OrdersApi.complete(order.id);
    if (detail.value?.id === order.id) detail.value = result.order;
    ElMessage.success(result.idempotentReplay ? '已恢复原开通记录' : '订单已完成，开通记录已生成');
    await loadOrders();
  } catch (error) {
    ElMessage.error(getApiErrorMessage(error));
    await loadOrders();
  } finally {
    completingOrderId.value = '';
  }
}

function getConsumptionKey(orderId: string) {
  const existing = consumptionKeys.get(orderId);
  if (existing) return existing;
  const key =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `consume-${crypto.randomUUID()}`
      : `consume-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  consumptionKeys.set(orderId, key);
  return key;
}

function getLifecycleKey(action: 'cancel' | 'refund', orderId: string) {
  const name = `${action}:${orderId}`;
  const existing = lifecycleKeys.get(name);
  if (existing) return existing;
  const key =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `${action}-${crypto.randomUUID()}`
      : `${action}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  lifecycleKeys.set(name, key);
  return key;
}

function statusMeta(status: V2OrderStatus) {
  return (
    statusOptions.find((option) => option.value === status) ?? {
      value: status,
      label: status,
      type: 'info' as const
    }
  );
}

function lockScopeLabel(value: 'by_service' | 'global') {
  return value === 'global' ? '整个 ID' : '当前业务';
}

function selectorLabel(option: V2OptionSelector) {
  return [option.country?.name, option.parent?.name, option.name].filter(Boolean).join(' / ');
}

function formatDecimal(value: string) {
  const [integer, fraction = ''] = value.split('.');
  const trimmedFraction = fraction.replace(/0+$/, '');
  return trimmedFraction ? `${integer}.${trimmedFraction}` : integer;
}

function formatNullableDecimal(value: string | null) {
  return value === null ? '-' : formatDecimal(value);
}

function profitClass(value: string | null) {
  if (value === null || Number(value) === 0) return 'v2-order-money';
  return Number(value) > 0 ? 'v2-order-profit--positive' : 'v2-order-profit--negative';
}

function formatDate(value: string | null) {
  if (!value) return '-';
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
  scope: 'orders',
  tier: 'critical',
  load: loadInitialData
});
</script>
