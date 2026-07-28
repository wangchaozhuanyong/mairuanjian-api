import { http, request } from '@/api/client';
import type {
  CreateV2CustomerInput,
  UpdateV2CustomerInput,
  V2Customer,
  V2CustomerListQuery,
  V2CustomerListResult,
  V2RevealInput
} from '@/v2/types/records';

export const idBusinessV2CustomersApi = {
  list(params: V2CustomerListQuery) {
    return request<V2CustomerListResult>(http.get('/id-business-v2/customers', { params }));
  },
  get(id: string) {
    return request<V2Customer>(http.get(`/id-business-v2/customers/${id}`));
  },
  create(payload: CreateV2CustomerInput) {
    return request<V2Customer>(http.post('/id-business-v2/customers', payload));
  },
  update(id: string, payload: UpdateV2CustomerInput) {
    return request<V2Customer>(http.patch(`/id-business-v2/customers/${id}`, payload));
  },
  revealPhone(id: string, payload: V2RevealInput) {
    return request<{ customerId: string; phone: string; revealedAt: string }>(
      http.post(`/id-business-v2/customers/${id}/reveal-phone`, payload)
    );
  },
  remove(id: string) {
    return request<{ deleted: true }>(http.delete(`/id-business-v2/customers/${id}`));
  }
};
