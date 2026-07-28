ALTER TABLE "id_business_v2_balance_ledger"
DROP CONSTRAINT "id_business_v2_balance_ledger_balance_amount_check";

ALTER TABLE "id_business_v2_balance_ledger"
ADD CONSTRAINT "id_business_v2_balance_ledger_balance_amount_check"
CHECK ("balance_amount" >= 0);

ALTER TABLE "id_business_v2_balance_ledger"
ADD CONSTRAINT "id_business_v2_balance_ledger_movement_amount_check"
CHECK ("balance_amount" > 0 OR "cost_amount" > 0);

ALTER TABLE "id_business_v2_balance_ledger"
DROP CONSTRAINT "id_business_v2_balance_ledger_business_reference_check";

ALTER TABLE "id_business_v2_balance_ledger"
ADD CONSTRAINT "id_business_v2_balance_ledger_business_reference_check"
CHECK (
  (
    "entry_type" = 'gift_card_credit'
    AND "direction" = 'credit'
    AND "gift_card_id" IS NOT NULL
    AND "order_id" IS NULL
    AND "reversal_of_entry_id" IS NULL
  )
  OR
  (
    "entry_type" IN ('gift_card_redeemed', 'gift_card_withdrawal')
    AND "direction" = 'debit'
    AND "gift_card_id" IS NOT NULL
    AND "order_id" IS NULL
    AND "reversal_of_entry_id" IS NOT NULL
  )
  OR
  (
    "entry_type" = 'order_consumption'
    AND "direction" = 'debit'
    AND "gift_card_id" IS NULL
    AND "order_id" IS NOT NULL
    AND "reversal_of_entry_id" IS NULL
  )
  OR
  (
    "entry_type" = 'order_consumption_reversal'
    AND "direction" = 'credit'
    AND "gift_card_id" IS NULL
    AND "order_id" IS NOT NULL
    AND "reversal_of_entry_id" IS NOT NULL
  )
  OR
  (
    "entry_type" = 'opening_balance'
    AND "direction" = 'credit'
    AND "gift_card_id" IS NULL
    AND "order_id" IS NULL
    AND "reversal_of_entry_id" IS NULL
  )
  OR
  (
    "entry_type" = 'manual_adjustment'
    AND "direction" = 'adjustment'
    AND "gift_card_id" IS NULL
    AND "order_id" IS NULL
    AND "reversal_of_entry_id" IS NULL
  )
);
