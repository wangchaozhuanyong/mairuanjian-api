export const CODE_DELIVERY_ADAPTER_PARAMETER_PREFIX = 'code_delivery_adapter_';
export const CODE_DELIVERY_ADAPTER_PARAMETER_GROUP = 'code_delivery_adapter';
export const CODE_DELIVERY_RATE_LIMIT_PARAMETER_PREFIX = 'code_delivery_rate_limit_';
export const CODE_DELIVERY_RATE_LIMIT_PARAMETER_GROUP = 'code_delivery_rate_limit';
export const EXTERNAL_CODE_DELIVERY_TIMEOUT_MS = 15_000;
export const EXTERNAL_CODE_DELIVERY_DEFAULT_RETRY_MAX_ATTEMPTS = 1;
export const EXTERNAL_CODE_DELIVERY_MAX_RETRY_MAX_ATTEMPTS = 5;
export const EXTERNAL_CODE_DELIVERY_DEFAULT_RETRY_DELAY_MS = 1_000;
export const EXTERNAL_CODE_DELIVERY_MAX_RETRY_DELAY_MS = 30_000;
export const EXTERNAL_CODE_DELIVERY_RATE_LIMIT_WINDOW_MS = 60_000;
export const EXTERNAL_CODE_DELIVERY_DEFAULT_RATE_LIMIT_MAX_PER_MINUTE = 0;
export const EXTERNAL_CODE_DELIVERY_MAX_RATE_LIMIT_MAX_PER_MINUTE = 600;

const EXTERNAL_DELIVERY_PLACEHOLDER_HOSTS = new Set(['example.com', 'example.net', 'example.org']);
const EXTERNAL_DELIVERY_SUCCESS_VALUES = new Set(['success', 'ok', 'completed', 'delivered']);
const EXTERNAL_DELIVERY_FAILED_VALUES = new Set(['failed', 'failure', 'fail', 'error', 'rejected']);

export type CodeDeliveryAdapterAuthMode = 'none' | 'bearer' | 'x_api_key';

export interface CodeDeliveryAdapterValue {
  endpointUrl?: string | null;
  authMode?: CodeDeliveryAdapterAuthMode;
  accessTokenEncrypted?: string | null;
  accessTokenTail?: string | null;
  retryMaxAttempts?: number | null;
  retryDelayMs?: number | null;
  rateLimitMaxPerMinute?: number | null;
  updatedAt?: string | null;
}

export interface CodeExternalDeliveryAdapterRuntimeConfig {
  endpointUrl: string | null;
  authMode: CodeDeliveryAdapterAuthMode;
  accessToken: string | null;
  retryMaxAttempts: number;
  retryDelayMs: number;
  rateLimitMaxPerMinute: number;
}

export interface CodeExternalDeliveryPayload {
  orderId: string;
  externalOrderNo: string;
  buyerId?: string | null;
  itemId?: string | null;
  skuId?: string | null;
  itemTitle?: string | null;
  skuName?: string | null;
  quantity: number;
  deliveryContent: string;
  codes: Array<{
    codeTail: string;
    redeemCode: string;
  }>;
}

export interface ExternalDeliveryAttemptSummary {
  attempt: number;
  success: boolean;
  httpStatus: number | null;
  message: string;
}

export interface ExternalDeliverySendResult {
  success: boolean;
  httpStatus: number | null;
  message: string;
  requestCount: number;
  attempts: ExternalDeliveryAttemptSummary[];
}

export function getCodeDeliveryAdapterParameterKey(platformId: string) {
  return `${CODE_DELIVERY_ADAPTER_PARAMETER_PREFIX}${platformId}`;
}

export function getCodeDeliveryRateLimitParameterKey(platformId: string) {
  return `${CODE_DELIVERY_RATE_LIMIT_PARAMETER_PREFIX}${platformId}`;
}

export function getCodeExternalDeliveryEndpointBlockReason(endpointUrl: string) {
  let url: URL;
  try {
    url = new URL(endpointUrl);
  } catch {
    return '外部发货接口 URL 格式无效，不能执行真实平台发货';
  }

  const host = url.hostname.toLowerCase();
  const isPlaceholderHost =
    EXTERNAL_DELIVERY_PLACEHOLDER_HOSTS.has(host) ||
    [...EXTERNAL_DELIVERY_PLACEHOLDER_HOSTS].some((placeholderHost) =>
      host.endsWith(`.${placeholderHost}`)
    );

  if (!isPlaceholderHost) return null;

  return `外部发货接口仍是示例占位 URL（${host}），请按平台文档改成真实发货接口后再执行`;
}

export async function sendCodeExternalDelivery(
  payload: CodeExternalDeliveryPayload,
  adapter: CodeExternalDeliveryAdapterRuntimeConfig
): Promise<ExternalDeliverySendResult> {
  if (!adapter.endpointUrl) {
    return {
      success: false,
      httpStatus: null,
      message: 'External delivery endpoint is not configured',
      requestCount: 0,
      attempts: []
    };
  }

  const maxAttempts = Math.min(
    Math.max(adapter.retryMaxAttempts, 1),
    EXTERNAL_CODE_DELIVERY_MAX_RETRY_MAX_ATTEMPTS
  );
  const retryDelayMs = Math.min(
    Math.max(adapter.retryDelayMs, 0),
    EXTERNAL_CODE_DELIVERY_MAX_RETRY_DELAY_MS
  );
  const attempts: ExternalDeliveryAttemptSummary[] = [];
  let lastResult: Omit<ExternalDeliverySendResult, 'requestCount' | 'attempts'> | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await sendCodeExternalDeliveryOnce(payload, adapter);
    lastResult = result;
    attempts.push({
      attempt,
      success: result.success,
      httpStatus: result.httpStatus,
      message: result.message
    });

    if (result.success || !shouldRetryExternalDelivery(result) || attempt === maxAttempts) {
      break;
    }

    if (retryDelayMs > 0) {
      await delay(retryDelayMs);
    }
  }

  const finalResult =
    lastResult ??
    ({
      success: false,
      httpStatus: null,
      message: 'External delivery request failed'
    } satisfies Omit<ExternalDeliverySendResult, 'requestCount' | 'attempts'>);

  return {
    ...finalResult,
    requestCount: attempts.length,
    attempts
  };
}

async function sendCodeExternalDeliveryOnce(
  payload: CodeExternalDeliveryPayload,
  adapter: CodeExternalDeliveryAdapterRuntimeConfig
) {
  try {
    const response = await fetch(adapter.endpointUrl as string, {
      method: 'POST',
      headers: buildExternalDeliveryHeaders(adapter),
      body: JSON.stringify({
        orderId: payload.orderId,
        externalOrderNo: payload.externalOrderNo,
        buyerId: payload.buyerId,
        itemId: payload.itemId,
        skuId: payload.skuId,
        itemTitle: payload.itemTitle,
        skuName: payload.skuName,
        quantity: payload.quantity,
        deliveryContent: payload.deliveryContent,
        codes: payload.codes.map((code) => ({
          codeTail: code.codeTail,
          redeemCode: code.redeemCode
        }))
      }),
      signal: AbortSignal.timeout(EXTERNAL_CODE_DELIVERY_TIMEOUT_MS)
    });
    const responseText = await response.text();
    const parsedPayload = parseResponsePayload(responseText, response.headers.get('content-type'));
    const message = getExternalDeliveryResponseMessage(parsedPayload, response.status);
    const success = response.ok && isExternalDeliveryPayloadSuccess(parsedPayload);
    const fallbackMessage = response.ok
      ? getExternalDeliveryPayloadFailureReason(parsedPayload)
      : `External delivery endpoint returned HTTP ${response.status}`;
    const failureMessage =
      response.ok && fallbackMessage === 'External delivery endpoint missing success evidence'
        ? fallbackMessage
        : (message ?? fallbackMessage);

    return {
      success,
      httpStatus: response.status,
      message: success
        ? (message ?? 'External delivery endpoint accepted the order')
        : failureMessage
    };
  } catch (error) {
    return {
      success: false,
      httpStatus: null,
      message:
        error instanceof Error && error.message
          ? truncateMessage(error.message)
          : 'External delivery request failed'
    };
  }
}

function shouldRetryExternalDelivery(
  result: Omit<ExternalDeliverySendResult, 'requestCount' | 'attempts'>
) {
  if (result.success) return false;
  if (result.httpStatus === null) return true;
  return result.httpStatus === 408 || result.httpStatus === 429 || result.httpStatus >= 500;
}

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function buildExternalDeliveryHeaders(adapter: {
  authMode: CodeDeliveryAdapterAuthMode;
  accessToken: string | null;
}) {
  const headers: Record<string, string> = {
    accept: 'application/json',
    'content-type': 'application/json'
  };

  if (adapter.authMode === 'bearer' && adapter.accessToken) {
    headers.authorization = `Bearer ${adapter.accessToken}`;
  }

  if (adapter.authMode === 'x_api_key' && adapter.accessToken) {
    headers['x-api-key'] = adapter.accessToken;
  }

  return headers;
}

function parseResponsePayload(responseText: string, contentType: string | null) {
  if (!responseText.trim()) {
    return {};
  }

  if (contentType?.includes('json') || responseText.trim().startsWith('{')) {
    try {
      return JSON.parse(responseText) as Record<string, unknown>;
    } catch {
      return { raw: responseText };
    }
  }

  return { raw: responseText };
}

function isExternalDeliveryPayloadSuccess(payload: Record<string, unknown>) {
  return Boolean(getExternalDeliveryPayloadSuccessEvidence(payload));
}

function getExternalDeliveryPayloadSuccessEvidence(payload: Record<string, unknown>) {
  if (hasExternalDeliveryFailureSignal(payload)) return null;

  if (payload.success === true) return 'success:true';
  if (payload.ok === true) return 'ok:true';

  const status = getNullableString(payload.status)?.toLowerCase();
  if (status && EXTERNAL_DELIVERY_SUCCESS_VALUES.has(status)) {
    return 'status';
  }

  const deliveryStatus = getNullableString(payload.deliveryStatus)?.toLowerCase();
  if (deliveryStatus && EXTERNAL_DELIVERY_SUCCESS_VALUES.has(deliveryStatus)) {
    return 'deliveryStatus';
  }

  const result = getNullableString(payload.result)?.toLowerCase();
  if (result && EXTERNAL_DELIVERY_SUCCESS_VALUES.has(result)) {
    return 'result';
  }

  const code = getNullableString(payload.code ?? payload.errorCode ?? payload.errcode)
    ?.trim()
    .toLowerCase();
  if (code && ['0', '200', 'ok', 'success'].includes(code)) {
    return 'code';
  }

  return null;
}

function hasExternalDeliveryFailureSignal(payload: Record<string, unknown>) {
  if (payload.success === false || payload.ok === false) return true;
  const status = getNullableString(payload.status)?.toLowerCase();
  const deliveryStatus = getNullableString(payload.deliveryStatus)?.toLowerCase();
  const result = getNullableString(payload.result)?.toLowerCase();
  return Boolean(
    (status && EXTERNAL_DELIVERY_FAILED_VALUES.has(status)) ||
    (deliveryStatus && EXTERNAL_DELIVERY_FAILED_VALUES.has(deliveryStatus)) ||
    (result && EXTERNAL_DELIVERY_FAILED_VALUES.has(result))
  );
}

function getExternalDeliveryPayloadFailureReason(payload: Record<string, unknown>) {
  if (payload.success === false || payload.ok === false) {
    return 'External delivery endpoint returned explicit failure';
  }

  const status = getNullableString(payload.status)?.toLowerCase();
  const deliveryStatus = getNullableString(payload.deliveryStatus)?.toLowerCase();
  const result = getNullableString(payload.result)?.toLowerCase();
  const code = getNullableString(payload.code ?? payload.errorCode ?? payload.errcode);
  if (
    EXTERNAL_DELIVERY_FAILED_VALUES.has(status ?? '') ||
    EXTERNAL_DELIVERY_FAILED_VALUES.has(deliveryStatus ?? '') ||
    EXTERNAL_DELIVERY_FAILED_VALUES.has(result ?? '')
  ) {
    return 'External delivery endpoint rejected the order';
  }
  if (code && !['0', '200', 'ok', 'success'].includes(code.trim().toLowerCase())) {
    return `External delivery endpoint returned non-success code ${code}`;
  }

  return 'External delivery endpoint missing success evidence';
}

function getExternalDeliveryResponseMessage(payload: Record<string, unknown>, status: number) {
  return (
    getNullableString(payload.message) ??
    getNullableString(payload.errorMessage) ??
    getNullableString(payload.error) ??
    getNullableString(payload.msg) ??
    (status >= 200 && status < 300 ? null : `External delivery endpoint returned HTTP ${status}`)
  );
}

function getNullableString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function truncateMessage(value: string) {
  const normalized = value.replace(/\s+/g, ' ').trim();
  return normalized.length > 500 ? `${normalized.slice(0, 497)}...` : normalized;
}
