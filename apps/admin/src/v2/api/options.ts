import { http, request } from '@/api/client';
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
    return request<V2OptionListResult>(http.get('/id-business-v2/options', { params }));
  },
  listTypes() {
    return request<V2OptionTypesResult>(http.get('/id-business-v2/options/types'));
  },
  listSelectors(type: V2OptionType, parentId?: string) {
    return request<{ items: V2OptionSelector[] }>(
      http.get('/id-business-v2/options/selectors', {
        params: {
          type,
          parentId
        }
      })
    );
  },
  create(payload: CreateV2OptionInput) {
    return request<V2Option>(http.post('/id-business-v2/options', payload));
  },
  update(id: string, payload: UpdateV2OptionInput) {
    return request<V2Option>(http.patch(`/id-business-v2/options/${id}`, payload));
  },
  remove(id: string) {
    return request<{ deleted: true }>(http.delete(`/id-business-v2/options/${id}`));
  }
};
