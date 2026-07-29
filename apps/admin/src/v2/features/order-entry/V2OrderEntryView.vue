<template>
  <section class="v2-order-entry-page">
    <V2AsyncRegion
      skeleton="form"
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
              v-if="missingCustomersConfiguration && canCreateCustomer"
              variant="ghost"
              @click="quickCustomerVisible = true"
            >
              快速新增客户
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
          class="v2-horizontal-form v2-order-entry-form"
          :model="form"
          :rules="rules"
          label-position="left"
          label-width="112px"
          require-asterisk-position="right"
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

            <el-form-item label="客户" prop="customerId" class="v2-order-entry-customer-item">
              <div class="v2-order-entry-customer-control">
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
                <AppButton
                  v-if="canCreateCustomer"
                  class="v2-order-entry-add-customer"
                  variant="ghost"
                  @click="quickCustomerVisible = true"
                >
                  <el-icon><Plus /></el-icon>
                  新增客户
                </AppButton>
              </div>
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
            skeleton="cards"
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

      <V2OrderEntryResult
        :created-result="createdResult"
        :consumption-result="consumptionResult"
        :has-pending-consumption="hasPendingConsumption"
        :consuming="consuming"
        :format-decimal="formatDecimal"
        @retry="retryConsumption"
        @view-orders="router.push('/v2/orders')"
      />

      <V2QuickCustomerDrawer v-model="quickCustomerVisible" @created="handleCustomerCreated" />
    </V2AsyncRegion>
  </section>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { CircleCheck, Plus } from '@element-plus/icons-vue';
import AppButton from '@/components/ui/AppButton.vue';
import V2AsyncRegion from '@/v2/components/V2AsyncRegion.vue';
import V2SectionHeading from '@/v2/components/V2SectionHeading.vue';
import V2OrderEntryResult from './components/V2OrderEntryResult.vue';
import V2QuickCustomerDrawer from './components/V2QuickCustomerDrawer.vue';
import type { V2OrderEntryCustomer } from './contracts';
import { useOrderEntryPage } from './useOrderEntryPage';
import '@/v2/styles/order-entry.css';

const {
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
  candidateItems,
  selectedCandidate,
  missingOptionsConfiguration,
  missingCustomersConfiguration,
  canManageOptions,
  canViewCustomers,
  canCreateCustomer,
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
  customerLabel,
  formatDecimal
} = useOrderEntryPage();

const quickCustomerVisible = ref(false);

function handleCustomerCreated(customer: V2OrderEntryCustomer) {
  entryOptions.value = {
    ...entryOptions.value,
    customers: [customer, ...entryOptions.value.customers.filter((item) => item.id !== customer.id)]
  };
  form.customerId = customer.id;
  void nextTick(() => formRef.value?.clearValidate('customerId'));
}
</script>
