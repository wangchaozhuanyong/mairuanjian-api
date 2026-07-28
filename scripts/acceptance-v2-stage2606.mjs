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

function sleep(milliseconds) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));
}

async function main() {
  loadEnvFile('.env');
  loadEnvFile('apps/api/.env');

  const apiBaseUrl = trimTrailingSlash(
    process.env.V2_STAGE2606_ACCEPTANCE_API_BASE_URL ?? DEFAULT_API_BASE_URL
  );
  const username = process.env.V2_STAGE2606_ACCEPTANCE_USERNAME ?? process.env.SEED_ADMIN_USERNAME;
  const password = process.env.V2_STAGE2606_ACCEPTANCE_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD;
  const keepData = process.env.V2_STAGE2606_ACCEPTANCE_KEEP_DATA === '1';

  assert(username && password, '缺少 V2606 验收管理员账号配置');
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
  const secrets = new Set();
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
        remark: `V2606 API QA ${suffix}`,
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
    const result = await api(`/id-business-v2/gift-cards/${accountId}/credits`, {
      method: 'POST',
      body: form
    });
    giftCardIds.push(result.giftCard.id);
    objectIds.add(result.giftCard.id);
    objectIds.add(result.ledgerEntry.id);
    return result;
  }

  async function createFixture(
    index,
    { customerId, countryId, statusId, idSupplierId, topupSupplierId, serviceId }
  ) {
    const appleId = `v2606.qa.${suffix}.${index}@example.com`;
    const applePassword = `V2606-${suffix}-${index}-Password!`;
    const websiteAccount = `v2606.customer.${suffix}.${index}@example.com`;
    const initialGiftCardCode = `V2606${suffix}${index}INITIAL30`;
    for (const value of [appleId, applePassword, websiteAccount, initialGiftCardCode]) {
      secrets.add(value);
    }

    const account = await api('/id-business-v2/accounts', {
      method: 'POST',
      body: JSON.stringify({
        appleId,
        password: applePassword,
        countryOptionId: countryId,
        statusOptionId: statusId,
        supplierOptionId: idSupplierId,
        purchaseCost: '20',
        sortOrder: 2606 + index,
        remark: `V2606 Worker 验收 ID ${index}`
      })
    });
    accountIds.push(account.id);
    objectIds.add(account.id);

    await creditGiftCard(account.id, {
      code: initialGiftCardCode,
      faceValue: '30',
      exchangeRate: '3',
      supplierOptionId: topupSupplierId,
      idempotencyKey: `v2606-initial-credit-${suffix}-${index}`,
      remark: `V2606 建立原订单余额 ${index}`
    });

    const openedAt = new Date(Date.now() - 26 * 24 * 60 * 60 * 1000);
    const dueAt = new Date(Date.now() + (3 + index / 10) * 24 * 60 * 60 * 1000);
    const orderResult = await api('/id-business-v2/orders', {
      method: 'POST',
      body: JSON.stringify({
        customerId,
        serviceOptionId: serviceId,
        accountId: account.id,
        websiteAccount,
        receivedAmount: '70',
        balanceAmount: '5',
        openedAt: openedAt.toISOString(),
        dueAt: dueAt.toISOString(),
        lockScope: 'by_service',
        idempotencyKey: `v2606-source-order-${suffix}-${index}`,
        sortOrder: 2606 + index,
        remark: `V2606 Worker 原开通订单 ${index}`
      })
    });
    orderIds.push(orderResult.order.id);
    objectIds.add(orderResult.order.id);
    objectIds.add(orderResult.lock.id);

    const consumed = await api(`/id-business-v2/orders/${orderResult.order.id}/consume-balance`, {
      method: 'POST',
      body: JSON.stringify({
        idempotencyKey: `v2606-source-consume-${suffix}-${index}`
      })
    });
    objectIds.add(consumed.ledgerEntry.id);

    const completed = await api(`/id-business-v2/orders/${orderResult.order.id}/complete`, {
      method: 'POST'
    });
    activationIds.push(completed.activation.id);
    objectIds.add(completed.activation.id);
    return {
      account,
      sourceOrder: orderResult.order,
      activation: completed.activation,
      dueAt,
      topupSupplierId,
      secrets: { appleId, applePassword, websiteAccount, initialGiftCardCode }
    };
  }

  async function waitForOperation(operationId, predicate, label) {
    const deadline = Date.now() + 12_000;
    let operation = null;
    while (Date.now() < deadline) {
      operation = await prisma.idBusinessV2RenewalOperation.findUnique({
        where: { id: operationId }
      });
      if (operation && predicate(operation)) return operation;
      await sleep(100);
    }
    throw new Error(
      `${label}未在 12 秒内进入预期状态，最后状态为 ${operation?.status ?? 'missing'}`
    );
  }

  function assertManualWorkerResult(operation, expectedType) {
    assert(operation.operationType === expectedType, `${expectedType} 操作类型错误`);
    assert(operation.status === 'waiting_manual', `${expectedType} 未明确转人工`);
    assert(operation.appleOfficialExecuted === false, `${expectedType} 伪造了 Apple 官网成功`);
    assert(operation.workerAttemptCount >= 1, `${expectedType} 没有真实 Worker 尝试次数`);
    assert(
      operation.workerErrorCode === 'apple_action_worker_recipe_required',
      `${expectedType} 未保存动作配方缺失原因`
    );
    assert(operation.workerFinishedAt, `${expectedType} 未保存 Worker 完成时间`);
    assert(operation.workerConfigFingerprint, `${expectedType} 未保存 Worker 配置指纹`);
    assert(operation.workerResultPayload, `${expectedType} 未保存 Worker 结果`);
    const payload = operation.workerResultPayload;
    assert(payload.workerStatus === 'manual_required', `${expectedType} Worker 结果状态错误`);
    assert(payload.applePageEvidence === null, `${expectedType} 转人工结果不应伪造官网证据`);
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
    const unauthorizedRuntime = await request('/id-business-v2/renewals/workbench/worker-runtime');
    assert(
      unauthorizedRuntime.response.status === 401,
      `未登录 Worker 状态应返回 401，实际为 ${unauthorizedRuntime.response.status}`
    );
    const unauthorizedRetry = await request(
      '/id-business-v2/renewals/operations/11111111-1111-4111-8111-111111111111/retry-worker',
      { method: 'POST' }
    );
    assert(
      unauthorizedRetry.response.status === 401,
      `未登录 Worker 重试应返回 401，实际为 ${unauthorizedRetry.response.status}`
    );

    const login = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    assert(login?.accessToken, '管理员登录未返回 accessToken');
    token = login.accessToken;

    const runtimeBefore = await api('/id-business-v2/renewals/workbench/worker-runtime');
    assert(runtimeBefore.workerLoopEnabled === true, 'V2 Apple Worker 循环没有默认开启');
    assert(runtimeBefore.commandConfigured === true, 'Apple 动作 Worker 命令未配置');
    assert(runtimeBefore.actions.length === 3, 'Worker 状态没有覆盖充值、开通、取消');
    assert(
      runtimeBefore.actions.every(
        (action) => action.automaticReady === false && action.nextStep === 'manual_required'
      ),
      '无动作配方环境没有明确显示转人工'
    );

    const statusSelectors = await api('/id-business-v2/options/selectors?type=id_status');
    const normalStatus = statusSelectors.items.find((item) => item.code === 'normal');
    assert(normalStatus, '缺少系统固定 ID 状态 normal');

    const locationName = `V2606 QA 美国 ${suffix}`;
    const country = await createOption('country', locationName, null, { currencyCode: 'USD' });
    const category = await createOption('business_category', `V2606 QA 分类 ${suffix}`);
    const service = await createOption('service', `V2606 QA 业务 ${suffix}`, category.id, {
      countryOptionId: country.id,
      businessAmount: '10'
    });
    const idSupplier = await createOption('id_supplier', `V2606 QA ID供应商 ${suffix}`);
    const topupSupplier = await createOption('topup_supplier', `V2606 QA 加卡供应商 ${suffix}`);

    const customer = await api('/id-business-v2/customers', {
      method: 'POST',
      body: JSON.stringify({
        name: `V2606 QA 客户 ${suffix}`,
        serviceOptionIds: [service.id],
        sortOrder: 2606,
        remark: 'V2606 Apple Worker 真实边界验收客户'
      })
    });
    customerIds.push(customer.id);
    objectIds.add(customer.id);

    const fixtureConfig = {
      customerId: customer.id,
      countryId: country.id,
      statusId: normalStatus.id,
      idSupplierId: idSupplier.id,
      topupSupplierId: topupSupplier.id,
      serviceId: service.id
    };
    const [topupFixture, openFixture, cancelFixture] = await Promise.all([
      createFixture(1, fixtureConfig),
      createFixture(2, fixtureConfig),
      createFixture(3, fixtureConfig)
    ]);

    const topupCode = `V2606${suffix}TOPUP10`;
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
          idempotencyKey: `v2606-renewal-topup-${suffix}`,
          remark: 'V2606 Worker 充值验收'
        })
      }
    );
    giftCardIds.push(topupCreated.giftCard.id);
    operationIds.push(topupCreated.operation.id);
    objectIds.add(topupCreated.giftCard.id);
    objectIds.add(topupCreated.ledgerEntry.id);
    objectIds.add(topupCreated.operation.id);
    assert(topupCreated.operation.status === 'waiting_worker', '充值没有创建 waiting_worker 操作');
    assert(
      topupCreated.executionBoundary.workerOperationCreated === true,
      '充值未创建 Worker 操作'
    );
    assert(
      topupCreated.executionBoundary.appleOfficialTopupExecuted === false,
      '充值响应伪造了 Apple 官网兑换'
    );

    const openCreated = await api(
      `/id-business-v2/renewals/${openFixture.activation.id}/open-requests`,
      {
        method: 'POST',
        body: JSON.stringify({
          receivedAmount: '70',
          balanceAmount: '5',
          openedAt: openFixture.dueAt.toISOString(),
          dueAt: new Date(openFixture.dueAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          idempotencyKey: `v2606-renewal-open-${suffix}`,
          remark: 'V2606 Worker 开通验收'
        })
      }
    );
    operationIds.push(openCreated.operation.id);
    orderIds.push(openCreated.order.id);
    objectIds.add(openCreated.operation.id);
    objectIds.add(openCreated.order.id);
    assert(openCreated.operation.status === 'waiting_worker', '开通没有创建 waiting_worker 操作');
    assert(
      openCreated.executionBoundary.appleOfficialOpenExecuted === false,
      '开通响应伪造了 Apple 官网成功'
    );

    const cancelCreated = await api(
      `/id-business-v2/renewals/${cancelFixture.activation.id}/cancel-requests`,
      {
        method: 'POST',
        body: JSON.stringify({
          reason: 'V2606 验收：客户确认不再续费',
          idempotencyKey: `v2606-renewal-cancel-${suffix}`
        })
      }
    );
    operationIds.push(cancelCreated.operation.id);
    objectIds.add(cancelCreated.operation.id);
    assert(cancelCreated.operation.status === 'waiting_worker', '取消没有创建 waiting_worker 操作');
    assert(
      cancelCreated.executionBoundary.appleOfficialCancellationExecuted === false,
      '取消响应伪造了 Apple 官网成功'
    );

    const [topupOperation, openOperation, cancelOperation] = await Promise.all([
      waitForOperation(
        topupCreated.operation.id,
        (operation) => operation.status === 'waiting_manual',
        '充值 Worker'
      ),
      waitForOperation(
        openCreated.operation.id,
        (operation) => operation.status === 'waiting_manual',
        '开通 Worker'
      ),
      waitForOperation(
        cancelCreated.operation.id,
        (operation) => operation.status === 'waiting_manual',
        '取消 Worker'
      )
    ]);
    assertManualWorkerResult(topupOperation, 'topup');
    assertManualWorkerResult(openOperation, 'open');
    assertManualWorkerResult(cancelOperation, 'cancel');

    const openOrderStored = await prisma.idBusinessV2Order.findUniqueOrThrow({
      where: { id: openCreated.order.id }
    });
    assert(openOrderStored.status === 'waiting_external', '未获官网成功前开通订单状态被提前推进');
    const openLedgerCount = await prisma.idBusinessV2BalanceLedger.count({
      where: { orderId: openCreated.order.id }
    });
    assert(openLedgerCount === 0, '未获官网成功前开通订单提前扣除了系统余额');
    const openActivationCount = await prisma.idBusinessV2Activation.count({
      where: { orderId: openCreated.order.id }
    });
    assert(openActivationCount === 0, '未获官网成功前提前生成了开通记录');

    const cancelActivationStored = await prisma.idBusinessV2Activation.findUniqueOrThrow({
      where: { id: cancelFixture.activation.id }
    });
    assert(cancelActivationStored.status === 'active', '取消转人工时提前修改了原开通状态');

    const runtimeAfter = await api('/id-business-v2/renewals/workbench/worker-runtime');
    assert(runtimeAfter.queue.waitingManual >= 3, 'Worker 队列没有反映三条转人工任务');

    const workbenchResults = await Promise.all(
      [topupFixture, openFixture, cancelFixture].map((fixture) =>
        api(
          `/id-business-v2/renewals/workbench?keyword=${encodeURIComponent(
            fixture.sourceOrder.orderNo
          )}`
        )
      )
    );
    assert(
      workbenchResults[0].items[0]?.topupOperation?.status === 'waiting_manual',
      '工作台没有反馈充值转人工状态'
    );
    assert(
      workbenchResults[1].items[0]?.openOperation?.status === 'waiting_manual',
      '工作台没有反馈开通转人工状态'
    );
    assert(
      workbenchResults[2].items[0]?.cancelOperation?.status === 'waiting_manual',
      '工作台没有反馈取消转人工状态'
    );
    for (const workbench of workbenchResults) {
      const operation =
        workbench.items[0]?.topupOperation ??
        workbench.items[0]?.openOperation ??
        workbench.items[0]?.cancelOperation;
      assert(operation?.workerMessage?.includes('未配置动作配方'), '工作台没有返回真实转人工原因');
    }

    const retryResponse = await api(
      `/id-business-v2/renewals/operations/${cancelOperation.id}/retry-worker`,
      { method: 'POST' }
    );
    assert(retryResponse.status === 'waiting_worker', '转人工任务重试后没有重新排队');
    assert(retryResponse.appleOfficialExecuted === false, '重试响应伪造了 Apple 成功');
    const retriedCancelOperation = await waitForOperation(
      cancelOperation.id,
      (operation) =>
        operation.status === 'waiting_manual' &&
        operation.workerAttemptCount >= cancelOperation.workerAttemptCount + 1,
      '取消 Worker 重试'
    );
    assertManualWorkerResult(retriedCancelOperation, 'cancel');

    const retryAudit = await prisma.auditLog.findFirst({
      where: {
        action: 'id_business_v2.renewal.worker.retry',
        objectId: cancelOperation.id
      }
    });
    assert(retryAudit, 'Worker 重试缺少审计日志');

    let fakeSuccessRejected = false;
    try {
      await prisma.idBusinessV2RenewalOperation.update({
        where: { id: topupOperation.id },
        data: {
          status: 'external_succeeded_pending_settlement',
          appleOfficialExecuted: true
        }
      });
    } catch {
      fakeSuccessRejected = true;
    }
    assert(fakeSuccessRejected, '数据库允许把转人工结果强改成官网成功');

    const audits = await prisma.auditLog.findMany({
      where: {
        OR: [
          { objectId: { in: operationIds } },
          { action: { startsWith: 'id_business_v2.renewal.worker' } }
        ]
      }
    });
    const responseAndAuditJson = JSON.stringify({
      topupCreated,
      openCreated,
      cancelCreated,
      workbenchResults,
      retryResponse,
      audits
    });
    for (const secret of secrets) {
      assert(!responseAndAuditJson.includes(secret), 'Worker 响应或审计泄露了敏感明文');
    }

    resultSummary = {
      ok: true,
      suffix,
      checks: {
        unauthenticatedRuntimeAndRetryRejected: true,
        workerLoopEnabledByDefault: true,
        allThreeActionsReportedManualWithoutRecipes: true,
        topupOpenAndCancelWereReallyClaimedByWorker: true,
        appleOfficialExecutionRemainedFalse: true,
        manualReasonAndAttemptCountPersisted: true,
        openBalanceAndActivationSettlementDidNotRunEarly: true,
        cancellationDidNotMutateSourceActivation: true,
        workbenchReturnedAllThreeWorkerResults: true,
        retryWasAuditedAndReprocessed: true,
        databaseRejectedManualResultAsFakeSuccess: true,
        responsesAndAuditsContainNoSecrets: true,
        cleanupIsDeterministic: true
      },
      runtime: {
        workerLoopEnabled: runtimeAfter.workerLoopEnabled,
        automaticReadyActions: runtimeAfter.actions
          .filter((action) => action.automaticReady)
          .map((action) => action.taskType),
        queue: runtimeAfter.queue
      },
      records: {
        customerId: customer.id,
        accountIds,
        sourceOrderIds: [
          topupFixture.sourceOrder.id,
          openFixture.sourceOrder.id,
          cancelFixture.sourceOrder.id
        ],
        activationIds,
        operationIds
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
    throw new Error(`V2606 验收数据清理失败：${cleanupErrors.join(' | ')}`);
  }
  console.log(JSON.stringify(resultSummary, null, 2));
}

main().catch((error) => {
  console.error(`V2606 acceptance failed: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
