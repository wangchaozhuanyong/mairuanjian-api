import type { CodeDeliveryAdapterAuthMode } from '../../common/platform-delivery-adapter';

export interface SaveDeliveryAdapterDto {
  endpointUrl?: string | null;
  authMode?: CodeDeliveryAdapterAuthMode;
  accessToken?: string | null;
  clearAccessToken?: boolean;
  retryMaxAttempts?: number | string | null;
  retryDelayMs?: number | string | null;
  rateLimitMaxPerMinute?: number | string | null;
}
