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
    // Required configuration is reported below.
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function trimTrailingSlash(value) {
  return String(value).replace(/\/$/, '');
}

async function main() {
  loadEnvFile('.env');
  loadEnvFile('apps/api/.env');

  const apiBaseUrl = trimTrailingSlash(
    process.env.V2_STAGE2605_ACCEPTANCE_API_BASE_URL ?? DEFAULT_API_BASE_URL
  );
  const username = process.env.V2_STAGE2605_ACCEPTANCE_USERNAME ?? process.env.SEED_ADMIN_USERNAME;
  const password = process.env.V2_STAGE2605_ACCEPTANCE_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD;
  const keepData = process.env.V2_STAGE2605_ACCEPTANCE_KEEP_DATA === '1';

  assert(username && password, '缺少 V2605 验收管理员账号配置');
  assertLocalAcceptanceDatabase(apiBaseUrl, process.env.DATABASE_URL);

  const prisma = new PrismaClient();
  const suffix = `${Date.now()}`.slice(-10);
  const optionIds = [];
  const customerIds = [];
  const accountIds = [];
  const giftCardIds = [];
  const orderIds = [];
  const activationIds = [];
  const operationIds = [];
  const objectIds = new Set();
  let token = '';
  let primaryError = null;
  const cleanupErrors = [];
  let resultSummary = null;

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
      // The caller receives a short non-sensitive body excerpt.
    }
    return { response, json, text };
  }

  async function api(path, options = {}) {
    const result = await request(path, options);
    if (!result.response.ok) {
      throw new Error(
        `${options.method ?? 'GET'} ${path} -> ${result.response.status}: ${
          result.json?.message ?? result.text.slice(0, 160)
        }`
      );
    }
    return result.json?.data;
  }

  async function createOption(type, name, parentId, extra = {}) {
    const option = await api('/id-business-v2/options', {
      method: 'POST',
      body: JSON.stringify({
        type,
        name,
        parentId: parentId ?? null,
        remark: `V2605 API QA ${suffix}`,
        ...extra
      })
    });
    optionIds.push(option.id);
    objectIds.add(option.id);
    return option;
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

  async function cleanup() {
    const knownObjectIds = [...objectIds].filter(Boolean);
    if (knownObjectIds.length) {
      await prisma.sensitiveAccessLog.deleteMany({
        where: { objectId: { in: knownObjectIds } }
      });
      await prisma.auditLog.deleteMany({
        where: { objectId: { in: knownObjectIds } }
      });
    }
    if (operationIds.length || activationIds.length) {
      await prisma.idBusinessV2RenewalOperation.deleteMany({
        where: {
          OR: [
            ...(operationIds.length ? [{ id: { in: operationIds } }] : []),
            ...(activationIds.length ? [{ sourceActivationId: { in: activationIds } }] : [])
          ]
        }
      });
    }
    if (accountIds.length || orderIds.length || giftCardIds.length) {
      await prisma.idBusinessV2BalanceLedger.deleteMany({
        where: {
          OR: [
            ...(accountIds.length ? [{ accountId: { in: accountIds } }] : []),
            ...(orderIds.length ? [{ orderId: { in: orderIds } }] : []),
            ...(giftCardIds.length ? [{ giftCardId: { in: giftCardIds } }] : [])
          ]
        }
      });
    }
    if (orderIds.length) {
      await prisma.idBusinessV2Activation.deleteMany({
        where: { orderId: { in: orderIds } }
      });
      await prisma.idBusinessV2AccountLock.deleteMany({
        where: { orderId: { in: orderIds } }
      });
      await prisma.idBusinessV2Order.deleteMany({
        where: { id: { in: orderIds } }
      });
    }
    if (giftCardIds.length) {
      await prisma.idBusinessV2GiftCard.deleteMany({
        where: { id: { in: giftCardIds } }
      });
    }
    if (accountIds.length) {
      await prisma.idBusinessV2Account.deleteMany({
        where: { id: { in: accountIds } }
      });
    }
    if (customerIds.length) {
      await prisma.idBusinessV2Customer.deleteMany({
        where: { id: { in: customerIds } }
      });
    }
    for (const id of [...optionIds].reverse()) {
      await prisma.idBusinessV2Option.deleteMany({ where: { id } });
    }
  }

  try {
    const unauthorized = await request(
      '/id-business-v2/renewals/11111111-1111-4111-8111-111111111111/cancel-requests',
      {
        method: 'POST',
        body: JSON.stringify({})
      }
    );
    assert(
      unauthorized.response.status === 401,
      `未登录取消续费应返回 401，实际为 ${unauthorized.response.status}`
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

    const locationName = `V2605 QA 美国 ${suffix}`;
    const country = await createOption('country', locationName, null, { currencyCode: 'USD' });
    const category = await createOption('business_category', `V2605 QA 分类 ${suffix}`);
    const service = await createOption('service', `V2605 QA 业务 ${suffix}`, category.id, {
      countryOptionId: country.id,
      businessAmount: '10'
    });
    const idSupplier = await createOption('id_supplier', `V2605 QA ID供应商 ${suffix}`);
    const topupSupplier = await createOption('topup_supplier', `V2605 QA 加卡供应商 ${suffix}`);

    const customer = await api('/id-business-v2/customers', {
      method: 'POST',
      body: JSON.stringify({
        name: `V2605 QA 客户 ${suffix}`,
        serviceOptionIds: [service.id],
        sortOrder: 26,
        remark: 'V2605 取消续费真实验收客户'
      })
    });
    customerIds.push(customer.id);
    objectIds.add(customer.id);

    const websiteAccount = `v2605.customer.${suffix}@example.com`;
    const appleId = `v2605.qa.${suffix}@example.com`;
    const account = await api('/id-business-v2/accounts', {
      method: 'POST',
      body: JSON.stringify({
        appleId,
        password: `V2605-${suffix}-Password!`,
        countryOptionId: country.id,
        statusOptionId: normalStatus.id,
        supplierOptionId: idSupplier.id,
        purchaseCost: '20',
        sortOrder: 26,
        remark: 'V2605 取消续费真实验收 ID'
      })
    });
    accountIds.push(account.id);
    objectIds.add(account.id);

    const giftCardCode = `V2605${suffix}INITIAL30`;
    const initialCredit = await creditGiftCard(account.id, {
      code: giftCardCode,
      faceValue: '30',
      exchangeRate: '3',
      supplierOptionId: topupSupplier.id,
      idempotencyKey: `initial-credit-${suffix}`,
      remark: 'V2605 建立原订单余额'
    });
    giftCardIds.push(initialCredit.giftCard.id);
    objectIds.add(initialCredit.giftCard.id);
    objectIds.add(initialCredit.ledgerEntry.id);

    const openedAt = new Date();
    const dueAt = new Date(openedAt.getTime() + 4 * 24 * 60 * 60 * 1000);
    const source = await api('/id-business-v2/orders', {
      method: 'POST',
      body: JSON.stringify({
        customerId: customer.id,
        serviceOptionId: service.id,
        accountId: account.id,
        websiteAccount,
        receivedAmount: '70',
        balanceAmount: '10',
        openedAt: openedAt.toISOString(),
        dueAt: dueAt.toISOString(),
        lockScope: 'by_service',
        idempotencyKey: `source-order-${suffix}`,
        sortOrder: 26,
        remark: 'V2605 原开通订单'
      })
    });
    orderIds.push(source.order.id);
    objectIds.add(source.order.id);
    objectIds.add(source.lock.id);

    const consumed = await api(`/id-business-v2/orders/${source.order.id}/consume-balance`, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: `source-consume-${suffix}` })
    });
    objectIds.add(consumed.ledgerEntry.id);

    const completed = await api(`/id-business-v2/orders/${source.order.id}/complete`, {
      method: 'POST'
    });
    activationIds.push(completed.activation.id);
    objectIds.add(completed.activation.id);

    const [
      beforeAccount,
      beforeActivation,
      beforeOrderCount,
      beforeLedgerCount,
      beforeLegacyTasks
    ] = await Promise.all([
      prisma.idBusinessV2Account.findUniqueOrThrow({ where: { id: account.id } }),
      prisma.idBusinessV2Activation.findUniqueOrThrow({
        where: { id: completed.activation.id }
      }),
      prisma.idBusinessV2Order.count({ where: { accountId: account.id } }),
      prisma.idBusinessV2BalanceLedger.count({ where: { accountId: account.id } }),
      prisma.automationTask.count()
    ]);

    const invalidReason = await request(
      `/id-business-v2/renewals/${completed.activation.id}/cancel-requests`,
      {
        method: 'POST',
        body: JSON.stringify({
          reason: ' ',
          idempotencyKey: `renewal-cancel-invalid-${suffix}`
        })
      }
    );
    assert(
      invalidReason.response.status === 400,
      `空取消原因应返回 400，实际为 ${invalidReason.response.status}`
    );

    const cancelPayload = {
      reason: '客户确认到期后不再续费',
      idempotencyKey: `renewal-cancel-${suffix}`
    };
    const created = await api(
      `/id-business-v2/renewals/${completed.activation.id}/cancel-requests`,
      {
        method: 'POST',
        body: JSON.stringify(cancelPayload)
      }
    );
    operationIds.push(created.operation.id);
    objectIds.add(created.operation.id);

    assert(created.operation.targetOrderId === null, '取消续费请求伪造了目标订单');
    assert(created.operation.operationType === 'cancel', '取消续费操作类型错误');
    assert(created.operation.status === 'waiting_worker', '取消续费没有进入 waiting_worker');
    assert(created.operation.appleOfficialExecuted === false, '取消续费伪造了 Apple 成功');
    assert(created.executionBoundary.cancellationRequestCreated === true, '缺少取消请求创建边界');
    assert(
      created.executionBoundary.accountReservedByRenewalOperation === true,
      '缺少取消操作账号占用边界'
    );
    assert(
      created.executionBoundary.sourceActivationChanged === false,
      '取消请求提前修改了开通记录'
    );
    assert(created.executionBoundary.systemBalanceChanged === false, '取消请求提前修改了系统余额');
    assert(
      created.executionBoundary.appleOfficialCancellationExecuted === false,
      '取消请求伪造了 Apple 官网取消'
    );
    assert(created.executionBoundary.appleWorkerRequired === true, '缺少 Apple Worker 边界');

    const [
      storedAccount,
      storedActivation,
      storedOperation,
      afterOrderCount,
      afterLedgerCount,
      afterLegacyTasks
    ] = await Promise.all([
      prisma.idBusinessV2Account.findUniqueOrThrow({ where: { id: account.id } }),
      prisma.idBusinessV2Activation.findUniqueOrThrow({
        where: { id: completed.activation.id }
      }),
      prisma.idBusinessV2RenewalOperation.findUniqueOrThrow({
        where: { id: created.operation.id }
      }),
      prisma.idBusinessV2Order.count({ where: { accountId: account.id } }),
      prisma.idBusinessV2BalanceLedger.count({ where: { accountId: account.id } }),
      prisma.automationTask.count()
    ]);
    assert(
      storedAccount.currentBalance.equals(beforeAccount.currentBalance),
      '取消请求不应修改系统余额'
    );
    assert(
      storedAccount.balanceCostAmount.equals(beforeAccount.balanceCostAmount),
      '取消请求不应修改余额成本'
    );
    assert(storedActivation.status === beforeActivation.status, '取消请求不应修改开通状态');
    assert(
      storedActivation.statusChangedAt.getTime() === beforeActivation.statusChangedAt.getTime(),
      '取消请求不应改写开通状态时间'
    );
    assert(
      storedActivation.dueAt?.getTime() === beforeActivation.dueAt?.getTime(),
      '取消请求不应修改原到期时间'
    );
    assert(afterOrderCount === beforeOrderCount, '取消请求不应创建订单');
    assert(afterLedgerCount === beforeLedgerCount, '取消请求不应创建余额流水');
    assert(afterLegacyTasks === beforeLegacyTasks, '取消请求不应调用旧自动化任务');
    assert(storedOperation.targetOrderId === null, '数据库取消操作错误绑定了订单');
    assert(storedOperation.requestReason === cancelPayload.reason, '数据库未保存取消原因');
    assert(storedOperation.appleOfficialExecuted === false, '数据库伪造了 Apple 取消成功');

    let targetConstraintRejected = false;
    try {
      await prisma.idBusinessV2RenewalOperation.update({
        where: { id: storedOperation.id },
        data: { targetOrderId: source.order.id }
      });
    } catch {
      targetConstraintRejected = true;
    }
    assert(targetConstraintRejected, '数据库允许取消操作绑定伪造目标订单');

    const replay = await api(
      `/id-business-v2/renewals/${completed.activation.id}/cancel-requests`,
      {
        method: 'POST',
        body: JSON.stringify(cancelPayload)
      }
    );
    assert(replay.idempotentReplay === true, '相同取消请求没有幂等重放');
    assert(replay.operation.id === created.operation.id, '幂等重放返回了不同取消操作');

    const changedReplay = await request(
      `/id-business-v2/renewals/${completed.activation.id}/cancel-requests`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...cancelPayload,
          reason: '同一幂等键修改了取消原因'
        })
      }
    );
    assert(
      changedReplay.response.status === 409,
      `不同内容复用幂等键应返回 409，实际为 ${changedReplay.response.status}`
    );

    const duplicateSource = await request(
      `/id-business-v2/renewals/${completed.activation.id}/cancel-requests`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...cancelPayload,
          idempotencyKey: `renewal-cancel-duplicate-${suffix}`
        })
      }
    );
    assert(
      duplicateSource.response.status === 409,
      `同一开通记录重复取消应返回 409，实际为 ${duplicateSource.response.status}`
    );

    const competingOpen = await request(
      `/id-business-v2/renewals/${completed.activation.id}/open-requests`,
      {
        method: 'POST',
        body: JSON.stringify({
          receivedAmount: '70',
          balanceAmount: '5',
          openedAt: dueAt.toISOString(),
          dueAt: new Date(dueAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          idempotencyKey: `renewal-open-conflict-${suffix}`
        })
      }
    );
    assert(
      competingOpen.response.status === 409,
      `活动取消任务期间开通请求应返回 409，实际为 ${competingOpen.response.status}`
    );

    const workbench = await api(
      `/id-business-v2/renewals/workbench?keyword=${encodeURIComponent(source.order.orderNo)}`
    );
    assert(workbench.total === 1, '续费工作台没有返回原到期记录');
    assert(
      workbench.items[0].cancelOperation?.id === created.operation.id,
      '续费工作台没有返回取消操作'
    );
    assert(
      workbench.items[0].cancelOperation?.status === 'waiting_worker',
      '续费工作台取消状态错误'
    );
    assert(workbench.items[0].openOperation === null, '取消操作被错误显示为开通操作');

    await prisma.idBusinessV2AccountLock.updateMany({
      where: {
        orderId: source.order.id,
        status: 'active'
      },
      data: {
        status: 'expired',
        endedAt: new Date(),
        endReason: 'V2605 验收：验证取消操作独立占用账号'
      }
    });
    const matching = await api(
      `/id-business-v2/orders/matching-candidates?serviceOptionId=${service.id}&balanceAmount=5`
    );
    assert(
      !matching.items.some((item) => item.id === account.id),
      '活动取消操作没有从普通订单匹配中占用 ID'
    );

    const audits = await prisma.auditLog.findMany({
      where: {
        action: 'id_business_v2.renewal.cancel_request.create',
        objectId: created.operation.id
      }
    });
    assert(audits.length === 1, '取消续费请求缺少唯一审计');
    const auditJson = JSON.stringify(audits);
    assert(!auditJson.includes(websiteAccount), '取消续费审计泄露网站账号明文');
    assert(!auditJson.includes(appleId), '取消续费审计泄露 Apple ID 明文');
    assert(!auditJson.includes(cancelPayload.idempotencyKey), '取消续费审计泄露幂等键');
    assert(!auditJson.includes(giftCardCode), '取消续费审计泄露礼品卡明文');

    const responseJson = JSON.stringify({ created, replay, workbench });
    assert(!responseJson.includes(websiteAccount), '取消续费响应泄露网站账号明文');
    assert(!responseJson.includes(appleId), '取消续费响应泄露 Apple ID 明文');
    assert(!responseJson.includes(cancelPayload.idempotencyKey), '取消续费响应泄露幂等键');

    resultSummary = {
      ok: true,
      suffix,
      checks: {
        unauthenticatedRejected: true,
        reasonRequired: true,
        realWaitingCancellationCreated: true,
        noTargetOrderCreated: true,
        balanceCostLedgerAndActivationUnchanged: true,
        appleOfficialExecutionRemainedFalse: true,
        legacyAutomationWasNotCalled: true,
        databaseRejectedFakeTargetOrder: true,
        exactReplayWasIdempotent: true,
        changedReplayDuplicateSourceAndCompetingOpenRejected: true,
        renewalWorkbenchReturnedCancellationStatus: true,
        normalMatchingExcludedReservedAccount: true,
        auditAndResponsesContainNoSecrets: true,
        cleanupIsDeterministic: true
      },
      records: {
        customerId: customer.id,
        accountId: account.id,
        sourceOrderId: source.order.id,
        sourceActivationId: completed.activation.id,
        renewalOperationId: created.operation.id
      },
      cleanup: keepData ? 'kept_for_browser_verification' : 'completed'
    };
  } catch (error) {
    primaryError = error;
  } finally {
    if (!keepData || primaryError) {
      try {
        await cleanup();
      } catch (error) {
        cleanupErrors.push(error instanceof Error ? error.message : String(error));
      }
    }
    await prisma.$disconnect();
  }

  if (primaryError) throw primaryError;
  if (cleanupErrors.length) {
    throw new Error(`V2605 验收数据清理失败：${cleanupErrors.join(' | ')}`);
  }
  console.log(JSON.stringify(resultSummary, null, 2));
}

main().catch((error) => {
  console.error(`V2605 acceptance failed: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
