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
    process.env.V2_STAGE2604_ACCEPTANCE_API_BASE_URL ?? DEFAULT_API_BASE_URL
  );
  const username = process.env.V2_STAGE2604_ACCEPTANCE_USERNAME ?? process.env.SEED_ADMIN_USERNAME;
  const password = process.env.V2_STAGE2604_ACCEPTANCE_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD;
  const keepData = process.env.V2_STAGE2604_ACCEPTANCE_KEEP_DATA === '1';

  assert(username && password, '缺少 V2604 验收管理员账号配置');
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
        remark: `V2604 API QA ${suffix}`,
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
    if (operationIds.length || orderIds.length || activationIds.length) {
      await prisma.idBusinessV2RenewalOperation.deleteMany({
        where: {
          OR: [
            ...(operationIds.length ? [{ id: { in: operationIds } }] : []),
            ...(orderIds.length ? [{ targetOrderId: { in: orderIds } }] : []),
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
      '/id-business-v2/renewals/11111111-1111-4111-8111-111111111111/open-requests',
      {
        method: 'POST',
        body: JSON.stringify({})
      }
    );
    assert(
      unauthorized.response.status === 401,
      `未登录续费开通应返回 401，实际为 ${unauthorized.response.status}`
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

    const locationName = `V2604 QA 美国 ${suffix}`;
    const country = await createOption('country', locationName, null, { currencyCode: 'USD' });
    const category = await createOption('business_category', `V2604 QA 分类 ${suffix}`);
    const service = await createOption('service', `V2604 QA 业务 ${suffix}`, category.id, {
      countryOptionId: country.id,
      businessAmount: '10'
    });
    const idSupplier = await createOption('id_supplier', `V2604 QA ID供应商 ${suffix}`);
    const topupSupplier = await createOption('topup_supplier', `V2604 QA 加卡供应商 ${suffix}`);
    const settlementPlatform = await createOption(
      'settlement_platform',
      `V2604 QA 结算平台 ${suffix}`,
      null,
      { fixedFee: '1', percentageFee: '2' }
    );

    const customer = await api('/id-business-v2/customers', {
      method: 'POST',
      body: JSON.stringify({
        name: `V2604 QA 客户 ${suffix}`,
        serviceOptionIds: [service.id],
        sortOrder: 26,
        remark: 'V2604 续费开通真实验收客户'
      })
    });
    customerIds.push(customer.id);
    objectIds.add(customer.id);

    const websiteAccount = `v2604.customer.${suffix}@example.com`;
    const appleId = `v2604.qa.${suffix}@example.com`;
    const account = await api('/id-business-v2/accounts', {
      method: 'POST',
      body: JSON.stringify({
        appleId,
        password: `V2604-${suffix}-Password!`,
        countryOptionId: country.id,
        statusOptionId: normalStatus.id,
        supplierOptionId: idSupplier.id,
        purchaseCost: '20',
        sortOrder: 26,
        remark: 'V2604 续费开通真实验收 ID'
      })
    });
    accountIds.push(account.id);
    objectIds.add(account.id);

    const giftCardCode = `V2604${suffix}INITIAL30`;
    const initialCredit = await creditGiftCard(account.id, {
      code: giftCardCode,
      faceValue: '30',
      exchangeRate: '3',
      supplierOptionId: topupSupplier.id,
      idempotencyKey: `initial-credit-${suffix}`,
      remark: 'V2604 建立续费前余额'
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
        remark: 'V2604 原开通订单'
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

    const openOptions = await api('/id-business-v2/renewals/workbench/open-options');
    const returnedPlatform = openOptions.settlementPlatforms.find(
      (item) => item.id === settlementPlatform.id
    );
    assert(returnedPlatform, '续费开通选项没有返回启用的结算平台');
    assert(returnedPlatform.fixedFee === '1', '结算平台固定费用未按 Decimal 字符串返回');
    assert(returnedPlatform.percentageFee === '2', '结算平台费率未按 Decimal 字符串返回');

    const newOpenedAt = new Date(dueAt);
    const newDueAt = new Date(newOpenedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    const openPayload = {
      settlementPlatformOptionId: settlementPlatform.id,
      platformOrderNo: `V2604-RENEW-${suffix}`,
      receivedAmount: '100',
      balanceAmount: '8',
      openedAt: newOpenedAt.toISOString(),
      dueAt: newDueAt.toISOString(),
      idempotencyKey: `renewal-open-${suffix}`,
      sortOrder: 27,
      remark: 'V2604 等待 Apple Worker 执行'
    };
    const created = await api(`/id-business-v2/renewals/${completed.activation.id}/open-requests`, {
      method: 'POST',
      body: JSON.stringify(openPayload)
    });
    operationIds.push(created.operation.id);
    orderIds.push(created.order.id);
    objectIds.add(created.operation.id);
    objectIds.add(created.order.id);

    assert(created.order.status === 'waiting_external', '续费目标订单没有进入 waiting_external');
    assert(created.order.platformFeeAmount === '3', '续费目标订单平台手续费计算错误');
    assert(created.operation.status === 'waiting_worker', '续费操作没有进入 waiting_worker');
    assert(created.operation.appleOfficialExecuted === false, '续费操作伪造了 Apple 成功');
    assert(created.executionBoundary.renewalRequestCreated === true, '缺少续费请求创建边界');
    assert(
      created.executionBoundary.accountReservedByRenewalOperation === true,
      '缺少续费账号占用边界'
    );
    assert(created.executionBoundary.systemBalanceConsumed === false, '续费开通提前扣减了余额');
    assert(created.executionBoundary.activationCreated === false, '续费开通提前生成了开通记录');
    assert(
      created.executionBoundary.appleOfficialOpenExecuted === false,
      '续费开通伪造了 Apple 官网执行'
    );
    assert(created.executionBoundary.appleWorkerRequired === true, '缺少 Apple Worker 边界');

    const [storedAccount, storedOrder, operation, targetLedgerCount, targetActivationCount] =
      await Promise.all([
        prisma.idBusinessV2Account.findUniqueOrThrow({ where: { id: account.id } }),
        prisma.idBusinessV2Order.findUniqueOrThrow({ where: { id: created.order.id } }),
        prisma.idBusinessV2RenewalOperation.findUniqueOrThrow({
          where: { id: created.operation.id }
        }),
        prisma.idBusinessV2BalanceLedger.count({ where: { orderId: created.order.id } }),
        prisma.idBusinessV2Activation.count({ where: { orderId: created.order.id } })
      ]);
    assert(storedAccount.currentBalance.equals('20'), '续费请求创建后系统余额不应变化');
    assert(storedOrder.status === 'waiting_external', '数据库目标订单状态不正确');
    assert(storedOrder.balanceCostAmount.equals('0'), '等待 Apple 订单不应写入余额成本');
    assert(storedOrder.profitAmount === null, '等待 Apple 订单不应提前计算利润');
    assert(operation.appleOfficialExecuted === false, '数据库续费操作伪造了 Apple 成功');
    assert(targetLedgerCount === 0, '等待 Apple 订单不应生成余额流水');
    assert(targetActivationCount === 0, '等待 Apple 订单不应生成开通记录');

    const targetDetail = await api(`/id-business-v2/orders/${created.order.id}`);
    assert(targetDetail.operations.canConsume === false, '等待 Apple 订单错误开放了扣款');
    assert(targetDetail.operations.canComplete === false, '等待 Apple 订单错误开放了完成');
    assert(targetDetail.operations.canEdit === false, '等待 Apple 订单错误开放了人工修改');
    assert(targetDetail.operations.canCancel === false, '等待 Apple 订单错误开放了人工取消');

    const consumeRejected = await request(
      `/id-business-v2/orders/${created.order.id}/consume-balance`,
      {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: `target-consume-${suffix}` })
      }
    );
    assert(
      consumeRejected.response.status === 409,
      `等待 Apple 订单人工扣款应返回 409，实际为 ${consumeRejected.response.status}`
    );
    const completeRejected = await request(`/id-business-v2/orders/${created.order.id}/complete`, {
      method: 'POST'
    });
    assert(
      completeRejected.response.status === 409,
      `等待 Apple 订单人工完成应返回 409，实际为 ${completeRejected.response.status}`
    );

    const replay = await api(`/id-business-v2/renewals/${completed.activation.id}/open-requests`, {
      method: 'POST',
      body: JSON.stringify(openPayload)
    });
    assert(replay.idempotentReplay === true, '相同续费开通请求没有幂等重放');
    assert(replay.operation.id === created.operation.id, '幂等重放返回了不同操作');
    assert(replay.order.id === created.order.id, '幂等重放返回了不同订单');

    const changedReplay = await request(
      `/id-business-v2/renewals/${completed.activation.id}/open-requests`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...openPayload,
          balanceAmount: '9'
        })
      }
    );
    assert(
      changedReplay.response.status === 409,
      `不同内容复用幂等键应返回 409，实际为 ${changedReplay.response.status}`
    );

    const duplicateSource = await request(
      `/id-business-v2/renewals/${completed.activation.id}/open-requests`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...openPayload,
          idempotencyKey: `renewal-open-duplicate-${suffix}`
        })
      }
    );
    assert(
      duplicateSource.response.status === 409,
      `同一开通记录重复创建续费应返回 409，实际为 ${duplicateSource.response.status}`
    );

    const workbench = await api(
      `/id-business-v2/renewals/workbench?keyword=${encodeURIComponent(source.order.orderNo)}`
    );
    assert(workbench.total === 1, '续费工作台没有返回原到期记录');
    assert(
      workbench.items[0].openOperation?.id === created.operation.id,
      '续费工作台没有返回已创建的开通操作'
    );
    assert(
      workbench.items[0].openOperation?.targetOrderNo === created.order.orderNo,
      '续费工作台没有关联目标订单号'
    );

    await prisma.idBusinessV2AccountLock.updateMany({
      where: {
        orderId: source.order.id,
        status: 'active'
      },
      data: {
        status: 'expired',
        endedAt: new Date(),
        endReason: 'V2604 验收：验证续费操作独立占用账号'
      }
    });
    const matching = await api(
      `/id-business-v2/orders/matching-candidates?serviceOptionId=${service.id}&balanceAmount=8`
    );
    assert(
      !matching.items.some((item) => item.id === account.id),
      '活动续费操作没有从普通订单匹配中占用 ID'
    );

    const audits = await prisma.auditLog.findMany({
      where: {
        action: {
          in: [
            'id_business_v2.renewal.open_request.order_create',
            'id_business_v2.renewal.open_request.create'
          ]
        },
        objectId: {
          in: [created.order.id, created.operation.id]
        }
      }
    });
    assert(audits.length === 2, '续费开通请求缺少订单或操作审计');
    const auditJson = JSON.stringify(audits);
    assert(!auditJson.includes(websiteAccount), '续费开通审计泄露网站账号明文');
    assert(!auditJson.includes(appleId), '续费开通审计泄露 Apple ID 明文');
    assert(!auditJson.includes(openPayload.idempotencyKey), '续费开通审计泄露幂等键');
    assert(!auditJson.includes(giftCardCode), '续费开通审计泄露礼品卡明文');

    const responseJson = JSON.stringify({ created, replay, workbench });
    assert(!responseJson.includes(websiteAccount), '续费开通响应泄露网站账号明文');
    assert(!responseJson.includes(appleId), '续费开通响应泄露 Apple ID 明文');
    assert(!responseJson.includes(openPayload.idempotencyKey), '续费开通响应泄露幂等键');

    resultSummary = {
      ok: true,
      suffix,
      checks: {
        unauthenticatedRejected: true,
        realWaitingOrderAndReservationCreated: true,
        systemBalanceRemained20: true,
        noLedgerOrActivationCreated: true,
        appleOfficialExecutionRemainedFalse: true,
        waitingOrderCannotBeManuallyConsumedOrCompleted: true,
        exactReplayWasIdempotent: true,
        changedReplayAndDuplicateSourceRejected: true,
        renewalWorkbenchReturnedOperationStatus: true,
        normalMatchingExcludedReservedAccount: true,
        auditAndResponsesContainNoSecrets: true,
        cleanupIsDeterministic: true
      },
      records: {
        customerId: customer.id,
        accountId: account.id,
        sourceOrderId: source.order.id,
        sourceActivationId: completed.activation.id,
        targetOrderId: created.order.id,
        targetOrderNo: created.order.orderNo,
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
    throw new Error(`V2604 验收数据清理失败：${cleanupErrors.join(' | ')}`);
  }
  console.log(JSON.stringify(resultSummary, null, 2));
}

main().catch((error) => {
  console.error(`V2604 acceptance failed: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
