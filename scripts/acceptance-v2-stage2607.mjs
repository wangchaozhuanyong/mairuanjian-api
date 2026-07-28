#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { assertLocalAcceptanceDatabase } from './lib/development-data-cleanup.mjs';

const DEFAULT_API_BASE_URL = 'http://localhost:3000/api';

function loadEnvFile(filePath) {
  try {
    for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const separator = trimmed.indexOf('=');
      if (separator < 0) continue;
      process.env[trimmed.slice(0, separator)] ??= trimmed.slice(separator + 1);
    }
  } catch {
    // Missing configuration is reported by the assertions below.
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function trimTrailingSlash(value) {
  return String(value).replace(/\/$/, '');
}

function actionForOperation(operationType) {
  if (operationType === 'topup') return 'topup';
  if (operationType === 'open') return 'open_subscription';
  return 'cancel_subscription';
}

async function main() {
  loadEnvFile('.env');
  loadEnvFile('apps/api/.env');

  const apiBaseUrl = trimTrailingSlash(
    process.env.V2_STAGE2607_ACCEPTANCE_API_BASE_URL ?? DEFAULT_API_BASE_URL
  );
  const username = process.env.V2_STAGE2607_ACCEPTANCE_USERNAME ?? process.env.SEED_ADMIN_USERNAME;
  const password = process.env.V2_STAGE2607_ACCEPTANCE_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD;
  const databaseUrl = process.env.DATABASE_URL;

  assert(username && password, '缺少 V2607 验收管理员账号配置');
  assertLocalAcceptanceDatabase(apiBaseUrl, databaseUrl);
  const parsedDatabaseUrl = new URL(databaseUrl);
  assert(
    parsedDatabaseUrl.pathname.toLowerCase().includes('v2607_acceptance'),
    'V2607 含不可变证据，只能在名称包含 v2607_acceptance 的一次性数据库运行'
  );

  const prisma = new PrismaClient();
  const suffix = `${Date.now()}`.slice(-10);
  const fingerprint = `sha256:${'a'.repeat(64)}`;
  const secrets = new Set();
  let token = '';

  async function request(path, options = {}) {
    const isFormData = options.body instanceof FormData;
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers: {
        ...(!isFormData ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {})
      }
    });
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // Callers receive a short body excerpt on failure.
    }
    return { response, json, text };
  }

  async function api(path, options = {}) {
    const result = await request(path, options);
    if (!result.response.ok) {
      throw new Error(
        `${options.method ?? 'GET'} ${path} -> ${result.response.status}: ${
          result.json?.message ?? result.text.slice(0, 180)
        }`
      );
    }
    return result.json?.data;
  }

  async function createOption(type, name, parentId, extra = {}) {
    return api('/id-business-v2/options', {
      method: 'POST',
      body: JSON.stringify({
        type,
        name,
        parentId: parentId ?? null,
        remark: `V2607 isolated QA ${suffix}`,
        ...extra
      })
    });
  }

  async function creditGiftCard(accountId, payload) {
    const form = new FormData();
    for (const [key, value] of Object.entries(payload)) {
      form.set(key, value);
    }
    return api(`/id-business-v2/gift-cards/${accountId}/credits`, {
      method: 'POST',
      body: form
    });
  }

  async function createFixture(index, config) {
    const appleId = `v2607.qa.${suffix}.${index}@example.com`;
    const applePassword = `V2607-${suffix}-${index}-Password!`;
    const websiteAccount = `v2607.customer.${suffix}.${index}@example.com`;
    const initialGiftCardCode = `V2607${suffix}${index}INITIAL30`;
    for (const value of [appleId, applePassword, websiteAccount, initialGiftCardCode]) {
      secrets.add(value);
    }

    const account = await api('/id-business-v2/accounts', {
      method: 'POST',
      body: JSON.stringify({
        appleId,
        password: applePassword,
        countryOptionId: config.countryId,
        statusOptionId: config.statusId,
        supplierOptionId: config.idSupplierId,
        purchaseCost: '20',
        sortOrder: 2607 + index,
        remark: `V2607 验收 ID ${index}`
      })
    });

    await creditGiftCard(account.id, {
      code: initialGiftCardCode,
      faceValue: '30',
      exchangeRate: '3',
      supplierOptionId: config.topupSupplierId,
      idempotencyKey: `v2607-initial-credit-${suffix}-${index}`,
      remark: `V2607 建立原订单余额 ${index}`
    });

    const openedAt = new Date(Date.now() - 26 * 24 * 60 * 60 * 1000);
    const dueAt = new Date(Date.now() + (3 + index / 10) * 24 * 60 * 60 * 1000);
    const orderCreated = await api('/id-business-v2/orders', {
      method: 'POST',
      body: JSON.stringify({
        customerId: config.customerId,
        serviceOptionId: config.serviceId,
        accountId: account.id,
        websiteAccount,
        receivedAmount: '70',
        balanceAmount: '5',
        openedAt: openedAt.toISOString(),
        dueAt: dueAt.toISOString(),
        lockScope: 'by_service',
        idempotencyKey: `v2607-source-order-${suffix}-${index}`,
        sortOrder: 2607 + index,
        remark: `V2607 原开通订单 ${index}`
      })
    });
    await api(`/id-business-v2/orders/${orderCreated.order.id}/consume-balance`, {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: `v2607-source-consume-${suffix}-${index}`
      })
    });
    const completed = await api(`/id-business-v2/orders/${orderCreated.order.id}/complete`, {
      method: 'POST'
    });
    return {
      account,
      sourceOrder: orderCreated.order,
      activation: completed.activation,
      dueAt
    };
  }

  async function markOfficialSuccess(operationId) {
    const operation = await prisma.idBusinessV2RenewalOperation.findUniqueOrThrow({
      where: { id: operationId }
    });
    const taskType = actionForOperation(operation.operationType);
    const startedAt = new Date(Date.now() - 2_000);
    const completedAt = new Date(Date.now() - 1_000);
    return prisma.idBusinessV2RenewalOperation.update({
      where: { id: operation.id },
      data: {
        status: 'external_succeeded_pending_settlement',
        appleOfficialExecuted: true,
        workerAttemptCount: 1,
        workerStartedAt: startedAt,
        workerFinishedAt: completedAt,
        workerConfigFingerprint: fingerprint,
        workerErrorCode: null,
        workerMessage: `V2607 隔离验收 ${taskType} 官网成功证据`,
        workerResultPayload: {
          source: 'v2607_isolated_acceptance_fixture',
          taskType,
          workerStatus: 'success',
          workerConfigFingerprint: fingerprint,
          message: 'Isolated acceptance fixture, not production Apple execution',
          applePageEvidence: {
            actionType: taskType,
            pageUrl: 'https://account.apple.com/account/manage?fixture=removed',
            pageTitle: 'Apple Account',
            completedAt: completedAt.toISOString(),
            evidenceSummary: `V2607 isolated ${taskType} completed evidence`,
            resultState: 'completed'
          },
          workerPayload: {
            fixture: true
          }
        }
      }
    });
  }

  async function markFailed(operationId) {
    const operation = await prisma.idBusinessV2RenewalOperation.findUniqueOrThrow({
      where: { id: operationId }
    });
    const taskType = actionForOperation(operation.operationType);
    return prisma.idBusinessV2RenewalOperation.update({
      where: { id: operation.id },
      data: {
        status: 'failed',
        appleOfficialExecuted: false,
        workerAttemptCount: 1,
        workerStartedAt: new Date(Date.now() - 2_000),
        workerFinishedAt: new Date(Date.now() - 1_000),
        workerConfigFingerprint: fingerprint,
        workerErrorCode: 'v2607_isolated_explicit_failure',
        workerMessage: 'V2607 隔离验收明确失败',
        workerResultPayload: {
          source: 'v2607_isolated_acceptance_fixture',
          taskType,
          workerStatus: 'failed',
          workerConfigFingerprint: fingerprint,
          message: 'Isolated explicit failure',
          applePageEvidence: null
        }
      }
    });
  }

  const unauthorizedDetail = await request(
    '/id-business-v2/renewals/operations/11111111-1111-4111-8111-111111111111'
  );
  assert(
    unauthorizedDetail.response.status === 401,
    `未登录证据详情应返回 401，实际为 ${unauthorizedDetail.response.status}`
  );
  const unauthorizedSettlement = await request(
    '/id-business-v2/renewals/operations/11111111-1111-4111-8111-111111111111/retry-settlement',
    { method: 'POST' }
  );
  assert(
    unauthorizedSettlement.response.status === 401,
    `未登录结算重试应返回 401，实际为 ${unauthorizedSettlement.response.status}`
  );

  const login = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
  assert(login?.accessToken, '管理员登录未返回 accessToken');
  token = login.accessToken;

  const statusSelectors = await api('/id-business-v2/options/selectors?type=id_status');
  const normalStatus = statusSelectors.items.find((item) => item.code === 'normal');
  assert(normalStatus, '缺少系统固定 ID 状态 normal');

  const locationName = `V2607 QA 美国 ${suffix}`;
  const country = await createOption('country', locationName, null, { currencyCode: 'USD' });
  const category = await createOption('business_category', `V2607 QA 分类 ${suffix}`);
  const service = await createOption('service', `V2607 QA 业务 ${suffix}`, category.id, {
    countryOptionId: country.id,
    businessAmount: '10'
  });
  const idSupplier = await createOption('id_supplier', `V2607 QA ID供应商 ${suffix}`);
  const topupSupplier = await createOption('topup_supplier', `V2607 QA 加卡供应商 ${suffix}`);
  const customer = await api('/id-business-v2/customers', {
    method: 'POST',
    body: JSON.stringify({
      name: `V2607 QA 客户 ${suffix}`,
      serviceOptionIds: [service.id],
      sortOrder: 2607,
      remark: 'V2607 不可变证据和结算验收客户'
    })
  });

  const fixtureConfig = {
    customerId: customer.id,
    countryId: country.id,
    statusId: normalStatus.id,
    idSupplierId: idSupplier.id,
    topupSupplierId: topupSupplier.id,
    serviceId: service.id
  };
  const [openFixture, cancelFixture, topupFixture, failedTopupFixture, failedOpenFixture] =
    await Promise.all([1, 2, 3, 4, 5].map((index) => createFixture(index, fixtureConfig)));

  const openCreated = await api(
    `/id-business-v2/renewals/${openFixture.activation.id}/open-requests`,
    {
      method: 'POST',
      body: JSON.stringify({
        receivedAmount: '70',
        balanceAmount: '5',
        openedAt: openFixture.dueAt.toISOString(),
        dueAt: new Date(openFixture.dueAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        idempotencyKey: `v2607-open-${suffix}`,
        remark: 'V2607 官网成功后开通结算'
      })
    }
  );
  await markOfficialSuccess(openCreated.operation.id);
  const openSettled = await api(
    `/id-business-v2/renewals/operations/${openCreated.operation.id}/retry-settlement`,
    { method: 'POST' }
  );
  assert(openSettled.status === 'completed', '开通官网成功后未完成本地结算');
  assert(openSettled.evidence?.actionType === 'open_subscription', '开通缺少类型化官网证据');
  assert(
    openSettled.evidence.pageUrl === 'https://account.apple.com/account/manage',
    '官网证据地址没有移除查询参数'
  );
  assert(openSettled.targetOrder.status === 'completed', '续费目标订单未完成');
  assert(openSettled.targetOrder.balanceCostAmount === '15', '续费余额成本计算错误');
  assert(openSettled.targetOrder.profitAmount === '55', '续费利润计算错误');
  const openAccount = await prisma.idBusinessV2Account.findUniqueOrThrow({
    where: { id: openFixture.account.id }
  });
  assert(openAccount.currentBalance.equals('20'), '开通结算没有真实扣减余额 25 -> 20');
  assert(openAccount.balanceCostAmount.equals('60'), '开通结算没有真实扣减成本 75 -> 60');
  const openLedger = await prisma.idBusinessV2BalanceLedger.findUnique({
    where: {
      orderId_entryType: {
        orderId: openCreated.order.id,
        entryType: 'order_consumption'
      }
    }
  });
  assert(openLedger?.balanceAmount.equals('5'), '开通结算缺少唯一消费流水');
  const renewedActivation = await prisma.idBusinessV2Activation.findUnique({
    where: { orderId: openCreated.order.id }
  });
  assert(renewedActivation?.autoRenewalStatus === 'enabled', '新开通记录未保存自动续费已开启');

  const cancelCreated = await api(
    `/id-business-v2/renewals/${cancelFixture.activation.id}/cancel-requests`,
    {
      method: 'POST',
      body: JSON.stringify({
        reason: 'V2607 验收：客户确认到期后不再续费',
        idempotencyKey: `v2607-cancel-${suffix}`
      })
    }
  );
  await markOfficialSuccess(cancelCreated.operation.id);
  const cancelSettled = await api(
    `/id-business-v2/renewals/operations/${cancelCreated.operation.id}/retry-settlement`,
    { method: 'POST' }
  );
  assert(cancelSettled.status === 'completed', '取消官网成功后未完成结算');
  assert(cancelSettled.source.autoRenewalStatus === 'disabled', '取消成功后未关闭自动续费状态');
  assert(cancelSettled.source.status === 'active', '取消自动续费错误地提前终止当前权益');

  const topupCode = `V2607${suffix}TOPUP10`;
  secrets.add(topupCode);
  const topupCreated = await api(
    `/id-business-v2/renewals/${topupFixture.activation.id}/topup-credit`,
    {
      method: 'POST',
      body: JSON.stringify({
        code: topupCode,
        faceValue: '10',
        exchangeRate: '3',
        supplierOptionId: topupSupplier.id,
        idempotencyKey: `v2607-topup-${suffix}`,
        remark: 'V2607 官网兑换核验'
      })
    }
  );
  const topupBeforeSettlement = await prisma.idBusinessV2Account.findUniqueOrThrow({
    where: { id: topupFixture.account.id }
  });
  await markOfficialSuccess(topupCreated.operation.id);
  const topupSettled = await api(
    `/id-business-v2/renewals/operations/${topupCreated.operation.id}/retry-settlement`,
    { method: 'POST' }
  );
  const topupAfterSettlement = await prisma.idBusinessV2Account.findUniqueOrThrow({
    where: { id: topupFixture.account.id }
  });
  assert(topupSettled.status === 'completed', '充值官网成功后未完成证据核验');
  assert(topupSettled.evidence?.actionType === 'topup', '充值缺少类型化官网证据');
  assert(
    topupAfterSettlement.currentBalance.equals(topupBeforeSettlement.currentBalance),
    '充值结算重复增加了系统余额'
  );
  assert(topupSettled.giftCard.status === 'credited', '官网兑换核验误用了被赎回反向状态');

  let evidenceMutationRejected = false;
  try {
    await prisma.idBusinessV2RenewalEvidence.update({
      where: { operationId: topupCreated.operation.id },
      data: { evidenceSummary: 'tampered evidence' }
    });
  } catch {
    evidenceMutationRejected = true;
  }
  assert(evidenceMutationRejected, '数据库允许修改已保存的官网证据');

  const failedTopupCode = `V2607${suffix}FAILTOPUP10`;
  secrets.add(failedTopupCode);
  const failedTopupCreated = await api(
    `/id-business-v2/renewals/${failedTopupFixture.activation.id}/topup-credit`,
    {
      method: 'POST',
      body: JSON.stringify({
        code: failedTopupCode,
        faceValue: '10',
        exchangeRate: '3',
        supplierOptionId: topupSupplier.id,
        idempotencyKey: `v2607-failed-topup-${suffix}`,
        remark: 'V2607 失败冲销'
      })
    }
  );
  await markOfficialSuccess(failedTopupCreated.operation.id);
  let completionWithoutEvidenceRejected = false;
  try {
    await prisma.idBusinessV2RenewalOperation.update({
      where: { id: failedTopupCreated.operation.id },
      data: {
        status: 'completed',
        settlementAttemptCount: 1,
        settlementStartedAt: new Date(),
        settlementFinishedAt: new Date(),
        settlementMessage: 'fake settlement',
        settledAt: new Date()
      }
    });
  } catch {
    completionWithoutEvidenceRejected = true;
  }
  assert(completionWithoutEvidenceRejected, '数据库允许无不可变证据的伪完成');
  await markFailed(failedTopupCreated.operation.id);
  const failedTopupResolved = await api(
    `/id-business-v2/renewals/operations/${failedTopupCreated.operation.id}/resolve-failure`,
    {
      method: 'POST',
      body: JSON.stringify({
        reason: '隔离验收确认 Apple 未兑换，冲销系统入账',
        idempotencyKey: `v2607-resolve-topup-${suffix}`
      })
    }
  );
  assert(failedTopupResolved.status === 'cancelled', '充值失败任务未关闭');
  assert(
    failedTopupResolved.failureResolution?.type === 'topup_reversed',
    '充值失败没有保存真实冲销结果'
  );
  const failedTopupAccount = await prisma.idBusinessV2Account.findUniqueOrThrow({
    where: { id: failedTopupFixture.account.id }
  });
  assert(failedTopupAccount.currentBalance.equals('25'), '充值失败没有把系统余额 35 冲回 25');
  const failedGiftCard = await prisma.idBusinessV2GiftCard.findUniqueOrThrow({
    where: { id: failedTopupCreated.giftCard.id }
  });
  assert(failedGiftCard.status === 'withdrawn', '充值失败礼品卡未进入撤回状态');
  const failedTopupReversal = await prisma.idBusinessV2BalanceLedger.findUnique({
    where: {
      giftCardId_entryType: {
        giftCardId: failedTopupCreated.giftCard.id,
        entryType: 'gift_card_withdrawal'
      }
    }
  });
  assert(failedTopupReversal, '充值失败缺少不可变撤回流水');

  const failedOpenCreated = await api(
    `/id-business-v2/renewals/${failedOpenFixture.activation.id}/open-requests`,
    {
      method: 'POST',
      body: JSON.stringify({
        receivedAmount: '70',
        balanceAmount: '5',
        openedAt: failedOpenFixture.dueAt.toISOString(),
        dueAt: new Date(failedOpenFixture.dueAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        idempotencyKey: `v2607-failed-open-${suffix}`,
        remark: 'V2607 开通失败释放'
      })
    }
  );
  await markFailed(failedOpenCreated.operation.id);
  const failedOpenResolved = await api(
    `/id-business-v2/renewals/operations/${failedOpenCreated.operation.id}/resolve-failure`,
    {
      method: 'POST',
      body: JSON.stringify({
        reason: '隔离验收确认 Apple 开通失败，释放目标订单',
        idempotencyKey: `v2607-resolve-open-${suffix}`
      })
    }
  );
  assert(
    failedOpenResolved.failureResolution?.type === 'open_released',
    '开通失败没有保存释放结果'
  );
  assert(failedOpenResolved.targetOrder.status === 'failed', '开通失败目标订单未变为失败');
  const failedOpenLedgerCount = await prisma.idBusinessV2BalanceLedger.count({
    where: { orderId: failedOpenCreated.order.id }
  });
  const failedOpenActivationCount = await prisma.idBusinessV2Activation.count({
    where: { orderId: failedOpenCreated.order.id }
  });
  assert(failedOpenLedgerCount === 0, '开通失败释放时错误写入余额流水');
  assert(failedOpenActivationCount === 0, '开通失败释放时错误生成开通记录');

  const detail = await api(`/id-business-v2/renewals/operations/${openCreated.operation.id}`);
  assert(detail.evidence?.payloadHash?.length === 64, '详情接口未返回证据哈希');
  assert(detail.account.appleIdMasked.includes('*'), '详情接口没有保持 Apple ID 脱敏');
  const workbench = await api(
    `/id-business-v2/renewals/workbench?keyword=${encodeURIComponent(
      openFixture.sourceOrder.orderNo
    )}`
  );
  assert(
    workbench.items[0]?.openOperation?.status === 'completed' &&
      workbench.items[0]?.openOperation?.evidenceAvailable === true,
    '续费工作台没有返回已结算和证据可用状态'
  );

  const audits = await prisma.auditLog.findMany({
    where: {
      module: 'id_business_v2',
      action: {
        startsWith: 'id_business_v2.renewal'
      }
    }
  });
  const responseAndAuditJson = JSON.stringify({
    openSettled,
    cancelSettled,
    topupSettled,
    failedTopupResolved,
    failedOpenResolved,
    detail,
    workbench,
    audits
  });
  for (const secret of secrets) {
    assert(!responseAndAuditJson.includes(secret), '结算响应或审计泄露了敏感明文');
  }

  await prisma.$disconnect();
  console.log(
    JSON.stringify(
      {
        ok: true,
        suffix,
        evidenceMode:
          'isolated contract fixture; this does not claim a production Apple action was executed',
        checks: {
          unauthenticatedEvidenceAndSettlementRejected: true,
          openEvidenceCreatedBalanceConsumedOrderCompletedActivationCreated: true,
          cancelDisabledAutoRenewalWithoutEndingCurrentEntitlement: true,
          topupEvidenceDidNotDoubleCreditSystemBalance: true,
          evidenceMutationRejectedByDatabase: true,
          completionWithoutEvidenceRejectedByDatabase: true,
          failedTopupReversedGiftCardLedgerAndBalance: true,
          failedOpenReleasedOrderWithoutLedgerOrActivation: true,
          detailAndWorkbenchReturnedMaskedEvidenceState: true,
          responsesAndAuditsContainNoSecrets: true
        },
        records: {
          openOperationId: openCreated.operation.id,
          cancelOperationId: cancelCreated.operation.id,
          topupOperationId: topupCreated.operation.id,
          failedTopupOperationId: failedTopupCreated.operation.id,
          failedOpenOperationId: failedOpenCreated.operation.id
        },
        cleanup:
          'destroy the disposable v2607_acceptance database container; immutable evidence is intentionally not row-deleted'
      },
      null,
      2
    )
  );
}

main().catch(async (error) => {
  console.error(`V2607 acceptance failed: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
