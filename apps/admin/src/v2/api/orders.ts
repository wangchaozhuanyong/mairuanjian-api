import { http, request } from '@/api/client';
import type {
  ConsumeV2OrderInput,
  ConsumeV2OrderResult,
  CancelV2OrderInput,
  CompleteV2OrderResult,
  CreateV2OrderInput,
  CreateV2OrderResult,
  DeleteV2OrderInput,
  DeleteV2OrderResult,
  RefundV2OrderInput,
  UpdateV2OrderInput,
  V2Order,
  V2OrderEntryOptions,
  V2OrderLifecycleResult,
  V2OrderListQuery,
  V2OrderListResult,
  V2OrderMatchingResult
} from '@/v2/types/orders';

export const idBusinessV2OrdersApi = {
  list(params: V2OrderListQuery) {
    return request<V2OrderListResult>(http.get('/id-business-v2/orders', { params }));
  },
  get(id: string) {
    return request<V2Order>(http.get(`/id-business-v2/orders/${id}`));
  },
  getEntryOptions(customerKeyword?: string) {
    return request<V2OrderEntryOptions>(
      http.get('/id-business-v2/orders/entry-options', {
        params: {
          customerKeyword
        }
      })
    );
  },
  findMatchingCandidates(params: {
    serviceOptionId: string;
    balanceAmount: string;
    limit?: number;
  }) {
    return request<V2OrderMatchingResult>(
      http.get('/id-business-v2/orders/matching-candidates', { params })
    );
  },
  create(payload: CreateV2OrderInput) {
    return request<CreateV2OrderResult>(http.post('/id-business-v2/orders', payload));
  },
  consumeBalance(id: string, payload: ConsumeV2OrderInput) {
    return request<ConsumeV2OrderResult>(
      http.post(`/id-business-v2/orders/${id}/consume-balance`, payload)
    );
  },
  complete(id: string) {
    return request<CompleteV2OrderResult>(http.post(`/id-business-v2/orders/${id}/complete`));
  },
  update(id: string, payload: UpdateV2OrderInput) {
    return request<V2Order>(http.patch(`/id-business-v2/orders/${id}`, payload));
  },
  refund(id: string, payload: RefundV2OrderInput) {
    return request<V2OrderLifecycleResult>(
      http.post(`/id-business-v2/orders/${id}/refund`, payload)
    );
  },
  cancel(id: string, payload: CancelV2OrderInput) {
    return request<V2OrderLifecycleResult>(
      http.post(`/id-business-v2/orders/${id}/cancel`, payload)
    );
  },
  remove(id: string, payload: DeleteV2OrderInput) {
    return request<DeleteV2OrderResult>(
      http.delete(`/id-business-v2/orders/${id}`, {
        data: payload
      })
    );
  }
};
