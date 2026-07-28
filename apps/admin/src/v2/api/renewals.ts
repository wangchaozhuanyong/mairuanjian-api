import { http, request } from '@/api/client';
import type {
  V2ManualRenewalOptions,
  V2ManualRenewalPayload,
  V2ManualRenewalResult,
  V2RenewalFilterOptions,
  V2RenewalWorkbenchQuery,
  V2RenewalWorkbenchResult
} from '@/v2/types/renewals';

export const idBusinessV2RenewalsApi = {
  listWorkbench(params: V2RenewalWorkbenchQuery) {
    return request<V2RenewalWorkbenchResult>(
      http.get('/id-business-v2/renewals/workbench', { params })
    );
  },
  listFilterOptions() {
    return request<V2RenewalFilterOptions>(
      http.get('/id-business-v2/renewals/workbench/filter-options')
    );
  },
  listManualRenewalOptions() {
    return request<V2ManualRenewalOptions>(
      http.get('/id-business-v2/renewals/workbench/manual-renewal-options')
    );
  },
  createManualRenewal(activationId: string, payload: V2ManualRenewalPayload) {
    return request<V2ManualRenewalResult>(
      http.post(`/id-business-v2/renewals/${activationId}/manual-renewals`, payload)
    );
  }
};
