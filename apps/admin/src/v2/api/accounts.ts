import { http, request } from '@/api/client';
import { withV2QueryInvalidation } from '@/v2/composables/useV2Query';
import { latestV2Request } from '@/v2/api/requestControl';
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
import type { V2OptionSelector } from '@/v2/types/options';

export const idBusinessV2AccountsApi = {
  list(params: V2AccountListQuery) {
    return latestV2Request('accounts:list', (signal) =>
      request<V2AccountListResult>(http.get('/id-business-v2/accounts', { params, signal }))
    );
  },
  bootstrap(params: V2AccountListQuery) {
    return latestV2Request('accounts:bootstrap', (signal) =>
      request<{
        list: V2AccountListResult;
        options: {
          countries: V2OptionSelector[];
          statuses: V2OptionSelector[];
          suppliers: V2OptionSelector[];
        };
        generatedAt: string;
      }>(http.get('/id-business-v2/accounts/bootstrap', { params, signal }))
    );
  },
  exportRows(params: Omit<V2AccountListQuery, 'page' | 'pageSize'>) {
    return request<V2AccountExportResult>(http.get('/id-business-v2/accounts/export', { params }));
  },
  importRows(rows: ImportV2AccountRowInput[]) {
    return withV2QueryInvalidation(
      request<V2AccountImportResult>(http.post('/id-business-v2/accounts/import', { rows })),
      ['accounts', 'balances', 'order-entry-options', 'renewals']
    );
  },
  get(id: string) {
    return request<V2Account>(http.get(`/id-business-v2/accounts/${id}`));
  },
  create(payload: CreateV2AccountInput) {
    return withV2QueryInvalidation(
      request<V2Account>(http.post('/id-business-v2/accounts', payload)),
      ['accounts', 'balances', 'order-entry-options', 'renewals']
    );
  },
  update(id: string, payload: UpdateV2AccountInput) {
    return withV2QueryInvalidation(
      request<V2Account>(http.patch(`/id-business-v2/accounts/${id}`, payload)),
      ['accounts', 'balances', 'balance-records', 'order-entry-options', 'renewals']
    );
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
    return withV2QueryInvalidation(
      request<{ deleted: true }>(http.delete(`/id-business-v2/accounts/${id}`)),
      ['accounts', 'balances', 'order-entry-options', 'renewals']
    );
  }
};
