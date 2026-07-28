import { http, request } from '@/api/client';
import { withV2QueryInvalidation } from '@/v2/composables/useV2Query';
import { latestV2Request } from '@/v2/api/requestControl';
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
import type { V2OptionSelector } from '@/v2/types/options';

export const idBusinessV2OrdersApi = {
  list(params: V2OrderListQuery) {
    return latestV2Request('orders:list', (signal) =>
      request<V2OrderListResult>(http.get('/id-business-v2/orders', { params, signal }))
    );
  },
  bootstrap(params: V2OrderListQuery) {
    return latestV2Request('orders:bootstrap', (signal) =>
      request<{
        list: V2OrderListResult;
        options: {
          services: V2OptionSelector[];
          settlementPlatforms: V2OptionSelector[];
        };
        generatedAt: string;
      }>(http.get('/id-business-v2/orders/bootstrap', { params, signal }))
    );
  },
  get(id: string) {
    return request<V2Order>(http.get(`/id-business-v2/orders/${id}`));
  },
  getEntryOptions(customerKeyword?: string) {
    return latestV2Request('orders:entry-options', (signal) =>
      request<V2OrderEntryOptions>(
        http.get('/id-business-v2/orders/entry-options', {
          params: {
            customerKeyword
          },
          signal
        })
      )
    );
  },
  findMatchingCandidates(params: {
    serviceOptionId: string;
    balanceAmount: string;
    limit?: number;
  }) {
    return latestV2Request('orders:matching-candidates', (signal) =>
      request<V2OrderMatchingResult>(
        http.get('/id-business-v2/orders/matching-candidates', { params, signal })
      )
    );
  },
  create(payload: CreateV2OrderInput) {
    return withV2QueryInvalidation(
      request<CreateV2OrderResult>(http.post('/id-business-v2/orders', payload)),
      ORDER_MUTATION_SCOPES
    );
  },
  consumeBalance(id: string, payload: ConsumeV2OrderInput) {
    return withV2QueryInvalidation(
      request<ConsumeV2OrderResult>(
        http.post(`/id-business-v2/orders/${id}/consume-balance`, payload)
      ),
      ORDER_MUTATION_SCOPES
    );
  },
  complete(id: string) {
    return withV2QueryInvalidation(
      request<CompleteV2OrderResult>(http.post(`/id-business-v2/orders/${id}/complete`)),
      ORDER_MUTATION_SCOPES
    );
  },
  update(id: string, payload: UpdateV2OrderInput) {
    return withV2QueryInvalidation(
      request<V2Order>(http.patch(`/id-business-v2/orders/${id}`, payload)),
      ORDER_MUTATION_SCOPES
    );
  },
  refund(id: string, payload: RefundV2OrderInput) {
    return withV2QueryInvalidation(
      request<V2OrderLifecycleResult>(http.post(`/id-business-v2/orders/${id}/refund`, payload)),
      ORDER_MUTATION_SCOPES
    );
  },
  cancel(id: string, payload: CancelV2OrderInput) {
    return withV2QueryInvalidation(
      request<V2OrderLifecycleResult>(http.post(`/id-business-v2/orders/${id}/cancel`, payload)),
      ORDER_MUTATION_SCOPES
    );
  },
  remove(id: string, payload: DeleteV2OrderInput) {
    return withV2QueryInvalidation(
      request<DeleteV2OrderResult>(
        http.delete(`/id-business-v2/orders/${id}`, {
          data: payload
        })
      ),
      ORDER_MUTATION_SCOPES
    );
  }
};

const ORDER_MUTATION_SCOPES = [
  'orders',
  'accounts',
  'balances',
  'balance-records',
  'activations',
  'renewals',
  'order-entry-options'
];
