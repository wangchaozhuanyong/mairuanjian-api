import { http, request } from '@/api/client';
import { latestV2Request } from '@/v2/api/requestControl';
import type {
  V2Activation,
  V2ActivationListQuery,
  V2ActivationListResult
} from '@/v2/types/activations';

export const idBusinessV2ActivationsApi = {
  list(params: V2ActivationListQuery) {
    return latestV2Request('activations:list', (signal) =>
      request<V2ActivationListResult>(http.get('/id-business-v2/activations', { params, signal }))
    );
  },
  get(id: string) {
    return request<V2Activation>(http.get(`/id-business-v2/activations/${id}`));
  }
};
