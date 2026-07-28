import { http, request } from '@/api/client';
import { withV2QueryInvalidation } from '@/v2/composables/useV2Query';
import { latestV2Request } from '@/v2/api/requestControl';
import type {
  V2BalanceLedgerListQuery,
  V2BalanceLedgerListResult,
  V2GiftCardMetadataPayload,
  V2GiftCardCreditPayload,
  V2GiftCardCreditResult,
  V2GiftCardRecord,
  V2GiftCardRecordListQuery,
  V2GiftCardRecordListResult,
  V2GiftCardReversalPayload,
  V2GiftCardReversalResult,
  V2ReversibleGiftCardListResult,
  V2TopupWorkbenchListQuery,
  V2TopupWorkbenchListResult
} from '@/v2/types/balances';
import type { V2OptionSelector } from '@/v2/types/options';

export const idBusinessV2BalancesApi = {
  listTopupWorkbench(params: V2TopupWorkbenchListQuery) {
    return latestV2Request('balances:workbench', (signal) =>
      request<V2TopupWorkbenchListResult>(
        http.get('/id-business-v2/balances/workbench', { params, signal })
      )
    );
  },
  bootstrapTopupWorkbench(params: V2TopupWorkbenchListQuery) {
    return latestV2Request('balances:workbench-bootstrap', (signal) =>
      request<{
        list: V2TopupWorkbenchListResult;
        options: {
          countries: V2OptionSelector[];
          suppliers: V2OptionSelector[];
        };
        generatedAt: string;
      }>(http.get('/id-business-v2/balances/workbench/bootstrap', { params, signal }))
    );
  },
  confirmGiftCardCredit(accountId: string, payload: V2GiftCardCreditPayload) {
    return withV2QueryInvalidation(
      request<V2GiftCardCreditResult>(
        http.post(`/id-business-v2/gift-cards/${accountId}/credits`, payload)
      ),
      ['balances', 'balance-records', 'accounts', 'orders', 'renewals', 'order-entry-options']
    );
  },
  listReversibleGiftCards(accountId: string) {
    return request<V2ReversibleGiftCardListResult>(
      http.get(`/id-business-v2/gift-cards/${accountId}/reversible`)
    );
  },
  reverseGiftCard(giftCardId: string, payload: V2GiftCardReversalPayload) {
    return withV2QueryInvalidation(
      request<V2GiftCardReversalResult>(
        http.post(`/id-business-v2/gift-cards/${giftCardId}/reversals`, payload)
      ),
      ['balances', 'balance-records', 'accounts', 'orders', 'renewals', 'order-entry-options']
    );
  },
  listGiftCardRecords(params: V2GiftCardRecordListQuery) {
    return latestV2Request('balances:gift-card-records', (signal) =>
      request<V2GiftCardRecordListResult>(
        http.get('/id-business-v2/gift-cards/records', { params, signal })
      )
    );
  },
  listBalanceLedger(params: V2BalanceLedgerListQuery) {
    return latestV2Request('balances:ledger', (signal) =>
      request<V2BalanceLedgerListResult>(
        http.get('/id-business-v2/gift-cards/balance-ledger', { params, signal })
      )
    );
  },
  bootstrapRecords(
    params:
      | ({ tab: 'giftCards' } & V2GiftCardRecordListQuery)
      | ({ tab: 'ledger' } & V2BalanceLedgerListQuery)
  ) {
    return latestV2Request('balances:records-bootstrap', (signal) =>
      request<
        | {
            tab: 'giftCards';
            list: V2GiftCardRecordListResult;
            options: {
              countries: V2OptionSelector[];
              suppliers: V2OptionSelector[];
            };
            generatedAt: string;
          }
        | {
            tab: 'ledger';
            list: V2BalanceLedgerListResult;
            options: {
              countries: V2OptionSelector[];
              suppliers: V2OptionSelector[];
            };
            generatedAt: string;
          }
      >(http.get('/id-business-v2/gift-cards/records/bootstrap', { params, signal }))
    );
  },
  updateGiftCardMetadata(giftCardId: string, payload: V2GiftCardMetadataPayload) {
    return withV2QueryInvalidation(
      request<V2GiftCardRecord>(
        http.patch(`/id-business-v2/gift-cards/${giftCardId}/metadata`, payload)
      ),
      ['balance-records']
    );
  }
};
