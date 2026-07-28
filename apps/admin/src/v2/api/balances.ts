import { http, request } from '@/api/client';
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

export const idBusinessV2BalancesApi = {
  listTopupWorkbench(params: V2TopupWorkbenchListQuery) {
    return request<V2TopupWorkbenchListResult>(
      http.get('/id-business-v2/balances/workbench', { params })
    );
  },
  confirmGiftCardCredit(accountId: string, payload: V2GiftCardCreditPayload) {
    return request<V2GiftCardCreditResult>(
      http.post(`/id-business-v2/gift-cards/${accountId}/credits`, payload)
    );
  },
  listReversibleGiftCards(accountId: string) {
    return request<V2ReversibleGiftCardListResult>(
      http.get(`/id-business-v2/gift-cards/${accountId}/reversible`)
    );
  },
  reverseGiftCard(giftCardId: string, payload: V2GiftCardReversalPayload) {
    return request<V2GiftCardReversalResult>(
      http.post(`/id-business-v2/gift-cards/${giftCardId}/reversals`, payload)
    );
  },
  listGiftCardRecords(params: V2GiftCardRecordListQuery) {
    return request<V2GiftCardRecordListResult>(
      http.get('/id-business-v2/gift-cards/records', { params })
    );
  },
  listBalanceLedger(params: V2BalanceLedgerListQuery) {
    return request<V2BalanceLedgerListResult>(
      http.get('/id-business-v2/gift-cards/balance-ledger', { params })
    );
  },
  updateGiftCardMetadata(giftCardId: string, payload: V2GiftCardMetadataPayload) {
    return request<V2GiftCardRecord>(
      http.patch(`/id-business-v2/gift-cards/${giftCardId}/metadata`, payload)
    );
  }
};
