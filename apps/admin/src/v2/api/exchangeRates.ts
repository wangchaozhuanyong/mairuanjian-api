import { http, request } from '@/api/client';
import type {
  CreateV2ExchangeRateEntryInput,
  UpdateV2ExchangeRateSettingsInput,
  V2ExchangeRateEffective,
  V2ExchangeRateEntry,
  V2ExchangeRateListQuery,
  V2ExchangeRateListResult,
  V2ExchangeRateOverview,
  V2ExchangeRateRunDetail,
  V2ExchangeRateRunListQuery,
  V2ExchangeRateRunListResult,
  V2ExchangeRateRuntime,
  V2ExchangeRateSettings
} from '@/v2/types/exchangeRates';

export const idBusinessV2ExchangeRatesApi = {
  listRuns(params: V2ExchangeRateRunListQuery) {
    return request<V2ExchangeRateRunListResult>(
      http.get('/id-business-v2/exchange-rates/runs', { params })
    );
  },
  getRun(id: string) {
    return request<V2ExchangeRateRunDetail>(http.get(`/id-business-v2/exchange-rates/runs/${id}`));
  },
  overview() {
    return request<V2ExchangeRateOverview>(http.get('/id-business-v2/exchange-rates/overview'));
  },
  runtime() {
    return request<V2ExchangeRateRuntime>(http.get('/id-business-v2/exchange-rates/runtime'));
  },
  effective() {
    return request<V2ExchangeRateEffective>(http.get('/id-business-v2/exchange-rates/effective'));
  },
  settings() {
    return request<V2ExchangeRateSettings>(http.get('/id-business-v2/exchange-rates/settings'));
  },
  updateSettings(input: UpdateV2ExchangeRateSettingsInput) {
    return request<V2ExchangeRateSettings>(
      http.patch('/id-business-v2/exchange-rates/settings', input)
    );
  },
  collect() {
    return request<{
      runId: string;
      midRateToRmb: string;
      validSampleCount: number;
    }>(http.post('/id-business-v2/exchange-rates/collect'));
  },
  listManualEntries(params: V2ExchangeRateListQuery) {
    return request<V2ExchangeRateListResult>(
      http.get('/id-business-v2/exchange-rates/manual-entries', { params })
    );
  },
  getManualEntry(id: string) {
    return request<V2ExchangeRateEntry>(
      http.get(`/id-business-v2/exchange-rates/manual-entries/${id}`)
    );
  },
  createManualEntry(input: CreateV2ExchangeRateEntryInput) {
    return request<V2ExchangeRateEntry>(
      http.post('/id-business-v2/exchange-rates/manual-entries', input)
    );
  },
  // Compatibility aliases for the original manual-ledger callers.
  list(params: V2ExchangeRateListQuery) {
    return this.listManualEntries(params);
  },
  get(id: string) {
    return this.getManualEntry(id);
  },
  create(input: CreateV2ExchangeRateEntryInput) {
    return this.createManualEntry(input);
  }
};
