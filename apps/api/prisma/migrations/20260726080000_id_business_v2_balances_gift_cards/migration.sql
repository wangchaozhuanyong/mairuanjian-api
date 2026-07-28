CREATE TYPE "IdBusinessV2GiftCardStatus" AS ENUM (
  'credited',
  'redeemed',
  'withdrawn'
);

CREATE TYPE "IdBusinessV2BalanceLedgerEntryType" AS ENUM (
  'gift_card_credit',
  'gift_card_redeemed',
  'gift_card_withdrawal'
);

CREATE TYPE "IdBusinessV2BalanceDirection" AS ENUM (
  'credit',
  'debit'
);

CREATE TABLE "id_business_v2_gift_cards" (
  "id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "supplier_option_id" UUID,
  "source_attachment_id" UUID,
  "code_encrypted" TEXT NOT NULL,
  "code_hash" VARCHAR(64) NOT NULL,
  "code_masked" VARCHAR(80) NOT NULL,
  "code_tail" VARCHAR(8) NOT NULL,
  "face_value" DECIMAL(18, 4) NOT NULL,
  "exchange_rate" DECIMAL(18, 8) NOT NULL,
  "cost_amount" DECIMAL(18, 4) NOT NULL,
  "status" "IdBusinessV2GiftCardStatus" NOT NULL,
  "status_changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "remark" TEXT,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "id_business_v2_gift_cards_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_gift_cards_face_value_check" CHECK ("face_value" > 0),
  CONSTRAINT "id_business_v2_gift_cards_exchange_rate_check" CHECK ("exchange_rate" > 0),
  CONSTRAINT "id_business_v2_gift_cards_cost_amount_check" CHECK ("cost_amount" > 0)
);

CREATE TABLE "id_business_v2_balance_ledger" (
  "id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "gift_card_id" UUID,
  "entry_type" "IdBusinessV2BalanceLedgerEntryType" NOT NULL,
  "direction" "IdBusinessV2BalanceDirection" NOT NULL,
  "balance_amount" DECIMAL(18, 4) NOT NULL,
  "cost_amount" DECIMAL(18, 4) NOT NULL,
  "balance_before" DECIMAL(18, 4) NOT NULL,
  "balance_after" DECIMAL(18, 4) NOT NULL,
  "cost_before" DECIMAL(18, 4) NOT NULL,
  "cost_after" DECIMAL(18, 4) NOT NULL,
  "average_cost_before" DECIMAL(18, 8) NOT NULL,
  "average_cost_after" DECIMAL(18, 8) NOT NULL,
  "reversal_of_entry_id" UUID,
  "idempotency_key" VARCHAR(160) NOT NULL,
  "remark" TEXT,
  "created_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "id_business_v2_balance_ledger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_balance_ledger_balance_amount_check" CHECK ("balance_amount" > 0),
  CONSTRAINT "id_business_v2_balance_ledger_cost_amount_check" CHECK ("cost_amount" >= 0),
  CONSTRAINT "id_business_v2_balance_ledger_balance_before_check" CHECK ("balance_before" >= 0),
  CONSTRAINT "id_business_v2_balance_ledger_balance_after_check" CHECK ("balance_after" >= 0),
  CONSTRAINT "id_business_v2_balance_ledger_cost_before_check" CHECK ("cost_before" >= 0),
  CONSTRAINT "id_business_v2_balance_ledger_cost_after_check" CHECK ("cost_after" >= 0),
  CONSTRAINT "id_business_v2_balance_ledger_average_cost_before_check" CHECK ("average_cost_before" >= 0),
  CONSTRAINT "id_business_v2_balance_ledger_average_cost_after_check" CHECK ("average_cost_after" >= 0),
  CONSTRAINT "id_business_v2_balance_ledger_gift_card_required_check" CHECK ("gift_card_id" IS NOT NULL),
  CONSTRAINT "id_business_v2_balance_ledger_direction_check" CHECK (
    (
      "entry_type" = 'gift_card_credit'
      AND "direction" = 'credit'
      AND "reversal_of_entry_id" IS NULL
    )
    OR
    (
      "entry_type" IN ('gift_card_redeemed', 'gift_card_withdrawal')
      AND "direction" = 'debit'
      AND "reversal_of_entry_id" IS NOT NULL
    )
  )
);

CREATE UNIQUE INDEX "id_business_v2_gift_cards_code_hash_key"
ON "id_business_v2_gift_cards"("code_hash");

CREATE INDEX "id_business_v2_gift_cards_account_id_created_at_idx"
ON "id_business_v2_gift_cards"("account_id", "created_at");

CREATE INDEX "id_business_v2_gift_cards_supplier_option_id_idx"
ON "id_business_v2_gift_cards"("supplier_option_id");

CREATE INDEX "id_business_v2_gift_cards_source_attachment_id_idx"
ON "id_business_v2_gift_cards"("source_attachment_id");

CREATE INDEX "id_business_v2_gift_cards_status_status_changed_at_idx"
ON "id_business_v2_gift_cards"("status", "status_changed_at");

CREATE INDEX "id_business_v2_gift_cards_created_by_user_id_idx"
ON "id_business_v2_gift_cards"("created_by_user_id");

CREATE UNIQUE INDEX "id_business_v2_balance_ledger_reversal_of_entry_id_key"
ON "id_business_v2_balance_ledger"("reversal_of_entry_id");

CREATE UNIQUE INDEX "id_business_v2_balance_ledger_idempotency_key_key"
ON "id_business_v2_balance_ledger"("idempotency_key");

CREATE UNIQUE INDEX "id_business_v2_balance_ledger_gift_card_id_entry_type_key"
ON "id_business_v2_balance_ledger"("gift_card_id", "entry_type");

CREATE INDEX "id_business_v2_balance_ledger_account_id_created_at_idx"
ON "id_business_v2_balance_ledger"("account_id", "created_at");

CREATE INDEX "id_business_v2_balance_ledger_gift_card_id_idx"
ON "id_business_v2_balance_ledger"("gift_card_id");

CREATE INDEX "id_business_v2_balance_ledger_entry_type_created_at_idx"
ON "id_business_v2_balance_ledger"("entry_type", "created_at");

CREATE INDEX "id_business_v2_balance_ledger_direction_created_at_idx"
ON "id_business_v2_balance_ledger"("direction", "created_at");

CREATE INDEX "id_business_v2_balance_ledger_created_by_user_id_idx"
ON "id_business_v2_balance_ledger"("created_by_user_id");

ALTER TABLE "id_business_v2_gift_cards"
ADD CONSTRAINT "id_business_v2_gift_cards_account_id_fkey"
FOREIGN KEY ("account_id") REFERENCES "id_business_v2_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_gift_cards"
ADD CONSTRAINT "id_business_v2_gift_cards_supplier_option_id_fkey"
FOREIGN KEY ("supplier_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_gift_cards"
ADD CONSTRAINT "id_business_v2_gift_cards_source_attachment_id_fkey"
FOREIGN KEY ("source_attachment_id") REFERENCES "attachments"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_gift_cards"
ADD CONSTRAINT "id_business_v2_gift_cards_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_gift_cards"
ADD CONSTRAINT "id_business_v2_gift_cards_updated_by_user_id_fkey"
FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_balance_ledger"
ADD CONSTRAINT "id_business_v2_balance_ledger_account_id_fkey"
FOREIGN KEY ("account_id") REFERENCES "id_business_v2_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_balance_ledger"
ADD CONSTRAINT "id_business_v2_balance_ledger_gift_card_id_fkey"
FOREIGN KEY ("gift_card_id") REFERENCES "id_business_v2_gift_cards"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_balance_ledger"
ADD CONSTRAINT "id_business_v2_balance_ledger_reversal_of_entry_id_fkey"
FOREIGN KEY ("reversal_of_entry_id") REFERENCES "id_business_v2_balance_ledger"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_balance_ledger"
ADD CONSTRAINT "id_business_v2_balance_ledger_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
