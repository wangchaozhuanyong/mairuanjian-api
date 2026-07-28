import { http, request } from '@/api/client';
import {
  fetchV2Query,
  invalidateV2Queries,
  type V2QueryContext
} from '@/v2/composables/useV2Query';
import { latestV2Request } from '@/v2/api/requestControl';
import type {
  CreateV2OptionInput,
  UpdateV2OptionInput,
  V2Option,
  V2OptionListQuery,
  V2OptionListResult,
  V2OptionSelector,
  V2OptionType,
  V2OptionTypesResult
} from '@/v2/types/options';

export const idBusinessV2OptionsApi = {
  list(params: V2OptionListQuery) {
    return latestV2Request('options:list', (signal) =>
      request<V2OptionListResult>(http.get('/id-business-v2/options', { params, signal }))
    );
  },
  bootstrap(params: V2OptionListQuery) {
    return latestV2Request('options:bootstrap', (signal) =>
      request<{
        types: V2OptionTypesResult;
        list: V2OptionListResult;
        generatedAt: string;
      }>(http.get('/id-business-v2/options/bootstrap', { params, signal }))
    );
  },
  listTypes() {
    return fetchV2Query({
      scope: 'options-reference',
      key: 'types',
      tier: 'reference',
      query: ({ signal }: V2QueryContext) =>
        request<V2OptionTypesResult>(http.get('/id-business-v2/options/types', { signal }))
    });
  },
  listSelectors(type: V2OptionType, parentId?: string) {
    return fetchV2Query({
      scope: 'options-reference',
      key: `selectors:${type}:${parentId ?? ''}`,
      tier: 'reference',
      query: ({ signal }: V2QueryContext) =>
        request<{ items: V2OptionSelector[] }>(
          http.get('/id-business-v2/options/selectors', {
            params: {
              type,
              parentId
            },
            signal
          })
        )
    });
  },
  async create(payload: CreateV2OptionInput) {
    const result = await request<V2Option>(http.post('/id-business-v2/options', payload));
    invalidateV2Queries(OPTION_MUTATION_SCOPES);
    return result;
  },
  async update(id: string, payload: UpdateV2OptionInput) {
    const result = await request<V2Option>(http.patch(`/id-business-v2/options/${id}`, payload));
    invalidateV2Queries(OPTION_MUTATION_SCOPES);
    return result;
  },
  async remove(id: string) {
    const result = await request<{ deleted: true }>(http.delete(`/id-business-v2/options/${id}`));
    invalidateV2Queries(OPTION_MUTATION_SCOPES);
    return result;
  }
};

const OPTION_MUTATION_SCOPES = [
  'options',
  'options-reference',
  'order-entry-options',
  'accounts',
  'customers',
  'orders',
  'balances',
  'balance-records',
  'renewals'
];
