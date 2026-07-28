import { http, request } from '@/api/client';
import type {
  CreateV2AccountInput,
  ImportV2AccountRowInput,
  UpdateV2AccountInput,
  V2Account,
  V2AccountExportResult,
  V2AccountImportResult,
  V2AccountListQuery,
  V2AccountListResult,
  V2AccountSecretField,
  V2RevealInput
} from '@/v2/types/records';

export const idBusinessV2AccountsApi = {
  list(params: V2AccountListQuery) {
    return request<V2AccountListResult>(http.get('/id-business-v2/accounts', { params }));
  },
  exportRows(params: Omit<V2AccountListQuery, 'page' | 'pageSize'>) {
    return request<V2AccountExportResult>(http.get('/id-business-v2/accounts/export', { params }));
  },
  importRows(rows: ImportV2AccountRowInput[]) {
    return request<V2AccountImportResult>(http.post('/id-business-v2/accounts/import', { rows }));
  },
  get(id: string) {
    return request<V2Account>(http.get(`/id-business-v2/accounts/${id}`));
  },
  create(payload: CreateV2AccountInput) {
    return request<V2Account>(http.post('/id-business-v2/accounts', payload));
  },
  update(id: string, payload: UpdateV2AccountInput) {
    return request<V2Account>(http.patch(`/id-business-v2/accounts/${id}`, payload));
  },
  revealSecret(id: string, field: V2AccountSecretField, payload: V2RevealInput) {
    return request<{
      accountId: string;
      field: V2AccountSecretField;
      value: string;
      revealedAt: string;
    }>(http.post(`/id-business-v2/accounts/${id}/reveal-secret`, { ...payload, field }));
  },
  remove(id: string) {
    return request<{ deleted: true }>(http.delete(`/id-business-v2/accounts/${id}`));
  }
};
