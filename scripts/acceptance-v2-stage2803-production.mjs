#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoPlaceholderSmokeInput } from './smoke-input-guard.mjs';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const allowLocal = args.includes('--allow-local');
const selfTest = args.includes('--self-test');
const defaultInputPath = '/secure/v2803-production-automation-smoke.json';
const fingerprintPattern = /^sha256:[a-f0-9]{64}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const amountPattern = /^\d+(\.\d{1,4})?$/;
const idempotencyPattern = /^[A-Za-z0-9._:-]{8,100}$/;
const failedStatuses = new Set(['failed', 'cancelled']);
const pendingManualStatuses = new Set(['waiting_verification', 'waiting_manual']);
const requiredActions = [
  { key: 'topup', taskType: 'topup', operationType: 'topup' },
  { key: 'open', taskType: 'open_subscription', operationType: 'open' },
  { key: 'cancel', taskType: 'cancel_subscription', operationType: 'cancel' }
];
const sensitiveKeyPattern =
  /(authorization|cookie|token|secret|password|credential|api[_-]?key|gift.?card.?code|verification.?code|one.?time.?code|^code$)/i;

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function toRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function getArgValue(name) {
  const index = args.indexOf(name);
  if (index >= 0) return args[index + 1] || null;
  const prefix = `${name}=`;
  const match = args.find((item) => item.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function isPathInside(parent, candidate) {
  return candidate === parent || candidate.startsWith(`${parent}${sep}`);
}

function loadSecureInput() {
  const configuredPath =
    normalizeString(getArgValue('--input')) ??
    normalizeString(process.env.V2803_PRODUCTION_AUTOMATION_SMOKE_INPUT) ??
    defaultInputPath;
  if (!isAbsolute(configuredPath)) {
    throw new Error('V2803 production automation input must use an absolute path');
  }
  if (!existsSync(configuredPath)) {
    throw new Error(
      `V2803 production automation input is missing. Create ${defaultInputPath} from the repository example and pass it with --input.`
    );
  }
  const inputPath = realpathSync(configuredPath);
  if (
    isPathInside(rootDir, inputPath) ||
    isPathInside('/tmp', inputPath) ||
    isPathInside('/var/tmp', inputPath)
  ) {
    throw new Error(
      'V2803 production automation input must stay outside the repository and temporary directories'
    );
  }
  const inputStat = statSync(inputPath);
  if (!inputStat.isFile()) throw new Error('V2803 production automation input must be a file');
  if ((inputStat.mode & 0o077) !== 0) {
    throw new Error('V2803 production automation input permissions must be 0600');
  }

  let input;
  try {
    input = toRecord(JSON.parse(readFileSync(inputPath, 'utf8')));
  } catch (error) {
    throw new Error(
      `V2803 production automation input must be valid JSON: ${
        error instanceof Error ? error.message : 'invalid JSON'
      }`,
      { cause: error }
    );
  }
  if (!input) throw new Error('V2803 production automation input root must be a JSON object');
  assertNoPlaceholderSmokeInput(input, 'V2803 production automation smoke');
  return input;
}

function getRequiredString(input, key, label = key) {
  const value = normalizeString(input[key]);
  if (!value) throw new Error(`${label} is required`);
  return value;
}

function getUuid(input, key, label) {
  const value = getRequiredString(input, key, label);
  if (!uuidPattern.test(value)) throw new Error(`${label} must be a UUID`);
  return value;
}

function getAmount(input, key, label, { allowZero = false } = {}) {
  const value = String(input[key] ?? '').trim();
  if (!amountPattern.test(value)) {
    throw new Error(`${label} must be a decimal with at most 4 decimal places`);
  }
  if ((!allowZero && toAmountUnits(value) <= 0n) || (allowZero && toAmountUnits(value) < 0n)) {
    throw new Error(`${label} must be ${allowZero ? 'non-negative' : 'greater than 0'}`);
  }
  return value;
}

function getIdempotencyKey(input, label) {
  const value = getRequiredString(input, 'idempotencyKey', `${label}.idempotencyKey`);
  if (!idempotencyPattern.test(value)) {
    throw new Error(`${label}.idempotencyKey must be 8-100 safe characters`);
  }
  return value;
}

function toAmountUnits(value) {
  const [integer, decimal = ''] = String(value).split('.');
  return BigInt(integer) * 10_000n + BigInt(decimal.padEnd(4, '0'));
}

function normalizeApiBaseUrl(input) {
  const value = getRequiredString(input, 'adminApiBaseUrl').replace(/\/+$/, '');
  const expectedHost = getRequiredString(input, 'expectedHost').toLowerCase();
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('adminApiBaseUrl must be a valid URL');
  }
  if (url.search || url.hash || !value.endsWith('/api')) {
    throw new Error('adminApiBaseUrl must end with /api and contain no query or fragment');
  }
  const localHost = ['127.0.0.1', 'localhost', '::1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(allowLocal && localHost && url.protocol === 'http:')) {
    throw new Error('adminApiBaseUrl must use HTTPS for production verification');
  }
  if (url.hostname.toLowerCase() !== expectedHost) {
    throw new Error('adminApiBaseUrl host does not match expectedHost');
  }
  return { value, expectedHost };
}

function normalizeConfig(input) {
  if (input.allowDestructiveActions !== true) {
    throw new Error(
      'allowDestructiveActions=true is required because this smoke redeems a gift card and changes subscriptions'
    );
  }
  if (input.requireFullCoverage !== true) {
    throw new Error('requireFullCoverage=true is required for V2803 three-action verification');
  }
  const api = normalizeApiBaseUrl(input);
  const expectedWorkerConfigFingerprint = getRequiredString(
    input,
    'expectedWorkerConfigFingerprint'
  );
  if (!fingerprintPattern.test(expectedWorkerConfigFingerprint)) {
    throw new Error('expectedWorkerConfigFingerprint must be a sha256 fingerprint');
  }
  const actionInput = toRecord(input.actions);
  if (!actionInput) throw new Error('actions must be an object');

  const timeoutMs = Number(input.timeoutMs ?? 20 * 60_000);
  const pollIntervalMs = Number(input.pollIntervalMs ?? 5_000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 60_000 || timeoutMs > 60 * 60_000) {
    throw new Error('timeoutMs must be between 60000 and 3600000');
  }
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 1_000 || pollIntervalMs > 30_000) {
    throw new Error('pollIntervalMs must be between 1000 and 30000');
  }

  return {
    adminApiBaseUrl: api.value,
    expectedHost: api.expectedHost,
    adminBearerToken: getRequiredString(input, 'adminBearerToken'),
    expectedWorkerConfigFingerprint,
    timeoutMs,
    pollIntervalMs,
    actions: {
      topup: normalizeTopupAction(actionInput.topup),
      open: normalizeOpenAction(actionInput.open),
      cancel: normalizeCancelAction(actionInput.cancel)
    }
  };
}

function normalizeAction(value, key) {
  const action = toRecord(value);
  if (!action || action.execute !== true) {
    throw new Error(`actions.${key}.execute=true is required`);
  }
  const payload = toRecord(action.payload);
  if (!payload) throw new Error(`actions.${key}.payload must be an object`);
  return {
    activationId: getUuid(action, 'activationId', `actions.${key}.activationId`),
    payload
  };
}

function normalizeTopupAction(value) {
  const action = normalizeAction(value, 'topup');
  return {
    ...action,
    payload: {
      code: getRequiredString(action.payload, 'code', 'actions.topup.payload.code'),
      faceValue: getAmount(action.payload, 'faceValue', 'actions.topup.payload.faceValue'),
      exchangeRate: getAmount(action.payload, 'exchangeRate', 'actions.topup.payload.exchangeRate'),
      supplierOptionId: getUuid(
        action.payload,
        'supplierOptionId',
        'actions.topup.payload.supplierOptionId'
      ),
      idempotencyKey: getIdempotencyKey(action.payload, 'actions.topup.payload'),
      remark: normalizeString(action.payload.remark)
    }
  };
}

function normalizeOpenAction(value) {
  const action = normalizeAction(value, 'open');
  const openedAt = new Date(getRequiredString(action.payload, 'openedAt'));
  const dueAt = new Date(getRequiredString(action.payload, 'dueAt'));
  const sortOrder =
    action.payload.sortOrder === undefined ? undefined : Number(action.payload.sortOrder);
  if (Number.isNaN(openedAt.getTime()) || Number.isNaN(dueAt.getTime())) {
    throw new Error('actions.open openedAt and dueAt must be valid date-times');
  }
  if (dueAt.getTime() <= openedAt.getTime()) {
    throw new Error('actions.open dueAt must be later than openedAt');
  }
  if (sortOrder !== undefined && (!Number.isInteger(sortOrder) || sortOrder < 0)) {
    throw new Error('actions.open.payload.sortOrder must be a non-negative integer');
  }
  return {
    ...action,
    payload: {
      settlementPlatformOptionId: normalizeString(action.payload.settlementPlatformOptionId),
      platformOrderNo: normalizeString(action.payload.platformOrderNo),
      receivedAmount: getAmount(
        action.payload,
        'receivedAmount',
        'actions.open.payload.receivedAmount',
        { allowZero: true }
      ),
      balanceAmount: getAmount(
        action.payload,
        'balanceAmount',
        'actions.open.payload.balanceAmount'
      ),
      openedAt: openedAt.toISOString(),
      dueAt: dueAt.toISOString(),
      idempotencyKey: getIdempotencyKey(action.payload, 'actions.open.payload'),
      sortOrder,
      remark: normalizeString(action.payload.remark)
    }
  };
}

function normalizeCancelAction(value) {
  const action = normalizeAction(value, 'cancel');
  const reason = getRequiredString(action.payload, 'reason', 'actions.cancel.payload.reason');
  if (reason.length < 2 || reason.length > 2_000) {
    throw new Error('actions.cancel.payload.reason must be 2-2000 characters');
  }
  return {
    ...action,
    payload: {
      reason,
      idempotencyKey: getIdempotencyKey(action.payload, 'actions.cancel.payload')
    }
  };
}

function redactText(value) {
  return String(value ?? '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{12,32}\b/g, '[REDACTED_CODE]')
    .replace(/\b\d{6,}\b/g, '[REDACTED_NUMBER]');
}

function redactValue(value, key = '', depth = 0) {
  if (sensitiveKeyPattern.test(key)) return '[REDACTED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactText(value);
  if (typeof value !== 'object') return value;
  if (depth > 6) return '[REDACTED_DEPTH]';
  if (Array.isArray(value)) return value.map((item) => redactValue(item, key, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([entryKey, entryValue]) => [
      entryKey,
      redactValue(entryValue, entryKey, depth + 1)
    ])
  );
}

async function request(config, path, { method = 'GET', json, form } = {}) {
  const response = await fetch(`${config.adminApiBaseUrl}/${path.replace(/^\/+/, '')}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.adminBearerToken}`,
      Accept: 'application/json',
      ...(json === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    body: form ?? (json === undefined ? undefined : JSON.stringify(json)),
    redirect: 'error',
    signal: AbortSignal.timeout(30_000)
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    // A sanitized status error is reported below.
  }
  if (!response.ok) {
    throw new Error(
      `${method} ${path} returned ${response.status}: ${redactText(
        payload?.message ?? 'non-JSON response'
      ).slice(0, 240)}`
    );
  }
  return payload?.data;
}

function findRuntimeAction(runtime, taskType) {
  return Array.isArray(runtime?.actions)
    ? runtime.actions.find((action) => action?.taskType === taskType)
    : null;
}

function assertRuntime(config, runtime) {
  if (runtime?.workerConfigFingerprint !== config.expectedWorkerConfigFingerprint) {
    throw new Error('runtime worker fingerprint does not match expectedWorkerConfigFingerprint');
  }
  if (runtime?.workerLoopOperational !== true || runtime?.runtimeBlockedErrorCode) {
    throw new Error('V2 Apple Worker loop is not operational');
  }
  for (const required of requiredActions) {
    const action = findRuntimeAction(runtime, required.taskType);
    if (!action?.recipeConfigured || !action?.recipeValid || !action?.automaticReady) {
      throw new Error(`${required.taskType} is not automatically ready`);
    }
    if (action.safetyLimitRequired && !action.safetyLimitConfigured) {
      throw new Error(`${required.taskType} is missing its automatic amount safety limit`);
    }
  }
  assertAmountWithinRuntimeLimit(
    config.actions.topup.payload.faceValue,
    findRuntimeAction(runtime, 'topup'),
    'topup faceValue'
  );
  assertAmountWithinRuntimeLimit(
    config.actions.open.payload.balanceAmount,
    findRuntimeAction(runtime, 'open_subscription'),
    'open balanceAmount'
  );
}

function assertAmountWithinRuntimeLimit(amount, runtimeAction, label) {
  const limit = normalizeString(runtimeAction?.safetyLimit);
  if (!limit || !amountPattern.test(limit)) {
    throw new Error(`${label} runtime safety limit is missing or invalid`);
  }
  if (toAmountUnits(amount) > toAmountUnits(limit)) {
    throw new Error(`${label} exceeds the current runtime safety limit`);
  }
}

async function createOperation(config, actionKey) {
  const action = config.actions[actionKey];
  if (actionKey === 'topup') {
    const form = new FormData();
    for (const [key, value] of Object.entries(action.payload)) {
      if (value !== null && value !== undefined) form.set(key, String(value));
    }
    return request(config, `id-business-v2/renewals/${action.activationId}/topup-credit`, {
      method: 'POST',
      form
    });
  }
  const endpoint = actionKey === 'open' ? 'open-requests' : 'cancel-requests';
  return request(config, `id-business-v2/renewals/${action.activationId}/${endpoint}`, {
    method: 'POST',
    json: action.payload
  });
}

async function waitForCompletedOperation(config, operationId, actionKey) {
  const deadline = Date.now() + config.timeoutMs;
  let lastStatus = null;
  while (Date.now() <= deadline) {
    const detail = await request(config, `id-business-v2/renewals/operations/${operationId}`);
    lastStatus = normalizeString(detail?.status);
    if (lastStatus === 'completed') return detail;
    if (failedStatuses.has(lastStatus)) {
      throw new Error(`${actionKey} operation ended with status ${lastStatus}`);
    }
    if (
      lastStatus &&
      !pendingManualStatuses.has(lastStatus) &&
      !['waiting_worker', 'processing', 'external_succeeded_pending_settlement'].includes(
        lastStatus
      )
    ) {
      throw new Error(`${actionKey} operation returned unexpected status ${lastStatus}`);
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, config.pollIntervalMs));
  }
  throw new Error(
    `${actionKey} operation did not complete before timeout; last status=${lastStatus ?? 'missing'}`
  );
}

function isAppleOfficialHttpsPage(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      (hostname === 'apple.com' || hostname.endsWith('.apple.com')) &&
      !/\/sign-?in\b/i.test(url.pathname)
    );
  } catch {
    return false;
  }
}

function assertCompletedDetail(detail, expected, fingerprint) {
  if (detail?.operationType !== expected.operationType) {
    throw new Error(`${expected.key} operation type does not match`);
  }
  if (
    detail.status !== 'completed' ||
    detail.appleOfficialExecuted !== true ||
    !detail.settlement?.settledAt
  ) {
    throw new Error(`${expected.key} is missing completed official execution and settlement`);
  }
  if (detail.worker?.configFingerprint !== fingerprint) {
    throw new Error(`${expected.key} worker fingerprint changed during execution`);
  }
  const evidence = detail.evidence;
  if (
    evidence?.actionType !== expected.taskType ||
    evidence.workerConfigFingerprint !== fingerprint ||
    !isAppleOfficialHttpsPage(evidence.pageUrl) ||
    !normalizeString(evidence.evidenceSummary) ||
    !fingerprintPattern.test(`sha256:${evidence.payloadHash ?? ''}`)
  ) {
    throw new Error(`${expected.key} is missing matching immutable Apple official evidence`);
  }
  if (Number.isNaN(new Date(evidence.completedAt).getTime())) {
    throw new Error(`${expected.key} evidence completedAt is invalid`);
  }
  if (
    expected.key === 'open' &&
    (!detail.resultActivation || detail.targetOrder?.status !== 'completed')
  ) {
    throw new Error('open operation did not create the settled activation and completed order');
  }
  if (expected.key === 'cancel' && detail.source?.autoRenewalStatus !== 'disabled') {
    throw new Error('cancel operation did not disable future auto renewal');
  }
  if (expected.key === 'topup' && !detail.giftCard) {
    throw new Error('topup operation is missing its credited gift card');
  }
}

async function runProductionSmoke(config) {
  const initialRuntime = await request(config, 'id-business-v2/renewals/workbench/worker-runtime');
  assertRuntime(config, initialRuntime);

  const results = [];
  for (const expected of requiredActions) {
    const created = await createOperation(config, expected.key);
    const operationId = normalizeString(created?.operation?.id);
    if (!operationId || !uuidPattern.test(operationId)) {
      throw new Error(`${expected.key} did not return a V2 renewal operation ID`);
    }
    const detail = await waitForCompletedOperation(config, operationId, expected.key);
    assertCompletedDetail(detail, expected, config.expectedWorkerConfigFingerprint);
    results.push({
      action: expected.taskType,
      operationId,
      status: detail.status,
      appleOfficialExecuted: detail.appleOfficialExecuted,
      settledAt: detail.settlement.settledAt,
      evidence: {
        evidenceId: detail.evidence.id,
        pageUrl: detail.evidence.pageUrl,
        completedAt: detail.evidence.completedAt,
        payloadHash: detail.evidence.payloadHash
      }
    });
  }

  const finalRuntime = await request(config, 'id-business-v2/renewals/workbench/worker-runtime');
  assertRuntime(config, finalRuntime);
  if (
    finalRuntime.productionAutomationReady !== true ||
    finalRuntime.evidence?.verifiedCount !== requiredActions.length ||
    finalRuntime.evidence?.allVerified !== true
  ) {
    throw new Error('V2803 final 3/3 production automation evidence gate did not pass');
  }

  return {
    ok: true,
    mode: allowLocal
      ? 'local_v2803_production_tool_verification'
      : 'production_v2803_automation_verification',
    checkedAt: new Date().toISOString(),
    expectedHost: config.expectedHost,
    workerConfigFingerprint: config.expectedWorkerConfigFingerprint,
    verifiedCount: results.length,
    requiredCount: requiredActions.length,
    productionAutomationReady: true,
    results
  };
}

function runSelfTest() {
  const fingerprint = `sha256:${'a'.repeat(64)}`;
  const evidenceHash = 'b'.repeat(64);
  const runtimeAction = {
    safetyLimit: '25'
  };
  assertAmountWithinRuntimeLimit('25', runtimeAction, 'self-test');
  let amountRejected = false;
  try {
    assertAmountWithinRuntimeLimit('25.0001', runtimeAction, 'self-test');
  } catch {
    amountRejected = true;
  }
  if (!amountRejected) throw new Error('self-test amount limit did not reject excess');

  let invalidSortOrderRejected = false;
  try {
    normalizeOpenAction({
      execute: true,
      activationId: '11111111-1111-4111-8111-111111111111',
      payload: {
        receivedAmount: '0',
        balanceAmount: '1',
        openedAt: '2026-07-26T11:00:00.000Z',
        dueAt: '2026-08-26T11:00:00.000Z',
        idempotencyKey: 'v2803-self-test-open',
        sortOrder: 1.5
      }
    });
  } catch {
    invalidSortOrderRejected = true;
  }
  if (!invalidSortOrderRejected) {
    throw new Error('self-test accepted a non-integer open sortOrder');
  }

  const baseDetail = {
    operationType: 'open',
    status: 'completed',
    appleOfficialExecuted: true,
    worker: { configFingerprint: fingerprint },
    settlement: { settledAt: '2026-07-26T12:00:00.000Z' },
    evidence: {
      actionType: 'open_subscription',
      workerConfigFingerprint: fingerprint,
      pageUrl: 'https://account.apple.com/account/manage',
      evidenceSummary: 'subscription active',
      completedAt: '2026-07-26T11:59:00.000Z',
      payloadHash: evidenceHash
    },
    resultActivation: { id: 'activation' },
    targetOrder: { status: 'completed' }
  };
  assertCompletedDetail(baseDetail, requiredActions[1], fingerprint);

  let fakeEvidenceRejected = false;
  try {
    assertCompletedDetail(
      {
        ...baseDetail,
        evidence: { ...baseDetail.evidence, pageUrl: 'https://apple.com.example.test/fake' }
      },
      requiredActions[1],
      fingerprint
    );
  } catch {
    fakeEvidenceRejected = true;
  }
  if (!fakeEvidenceRejected) throw new Error('self-test accepted non-Apple evidence');

  const redactedEvidence = redactValue({
    payloadHash: evidenceHash,
    errorCode: 'apple_action_worker_verification_required',
    code: 'ABCD1234EFGH5678'
  });
  if (
    redactedEvidence.payloadHash !== evidenceHash ||
    redactedEvidence.errorCode !== 'apple_action_worker_verification_required' ||
    redactedEvidence.code !== '[REDACTED]'
  ) {
    throw new Error('self-test evidence redaction contract failed');
  }

  return {
    ok: true,
    mode: 'self_test_only',
    checkedAt: new Date().toISOString(),
    amountLimitRejectedExcess: true,
    invalidSortOrderRejected: true,
    nonAppleEvidenceRejected: true,
    matchingCompletedEvidenceAccepted: true,
    evidenceHashPreserved: true,
    sensitiveCodeRedacted: true,
    v2803Complete: false
  };
}

function printResult(result) {
  if (jsonMode) {
    console.log(JSON.stringify(redactValue(result), null, 2));
    return;
  }
  if (result.mode === 'self_test_only') {
    console.log('V2803 production automation verifier self-test passed; no Apple action was run.');
    return;
  }
  console.log('V2803 production automation verification passed');
  console.log(`Worker fingerprint: ${result.workerConfigFingerprint}`);
  console.log(`Verified actions: ${result.verifiedCount}/${result.requiredCount}`);
}

try {
  const result = selfTest
    ? runSelfTest()
    : await runProductionSmoke(normalizeConfig(loadSecureInput()));
  printResult(result);
} catch (error) {
  const failure = redactValue({
    ok: false,
    mode: selfTest
      ? 'self_test_only'
      : allowLocal
        ? 'local_v2803_production_tool_verification'
        : 'production_v2803_automation_verification',
    checkedAt: new Date().toISOString(),
    v2803Complete: false,
    errorCode: 'V2803_PRODUCTION_AUTOMATION_FAILED',
    message: error instanceof Error ? error.message : 'Unknown verification failure'
  });
  if (jsonMode) console.log(JSON.stringify(failure, null, 2));
  else {
    console.error('V2803 production automation verification failed.');
    console.error(failure.message);
  }
  process.exitCode = 1;
}
