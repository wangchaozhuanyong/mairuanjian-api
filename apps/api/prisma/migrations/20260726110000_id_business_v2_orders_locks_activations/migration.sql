CREATE TYPE "IdBusinessV2OrderStatus" AS ENUM (
  'draft',
  'pending',
  'processing',
  'completed',
  'refunded',
  'cancelled',
  'failed'
);

CREATE TYPE "IdBusinessV2AccountLockScope" AS ENUM (
  'by_service',
  'global'
);

CREATE TYPE "IdBusinessV2AccountLockStatus" AS ENUM (
  'active',
  'released',
  'expired'
);

CREATE TYPE "IdBusinessV2ActivationStatus" AS ENUM (
  'active',
  'expired',
  'cancelled',
  'abnormal'
);

CREATE TABLE "id_business_v2_orders" (
  "id" UUID NOT NULL,
  "order_no" VARCHAR(40) NOT NULL,
  "customer_id" UUID NOT NULL,
  "service_option_id" UUID NOT NULL,
  "account_id" UUID,
  "settlement_platform_option_id" UUID,
  "platform_order_no" VARCHAR(160),
  "website_account_encrypted" TEXT,
  "website_account_hash" VARCHAR(64),
  "website_account_masked" VARCHAR(255),
  "received_amount" DECIMAL(18, 4) NOT NULL DEFAULT 0,
  "platform_fee_amount" DECIMAL(18, 4) NOT NULL DEFAULT 0,
  "account_cost_amount" DECIMAL(18, 4) NOT NULL DEFAULT 0,
  "balance_amount" DECIMAL(18, 4) NOT NULL DEFAULT 0,
  "balance_cost_amount" DECIMAL(18, 4) NOT NULL DEFAULT 0,
  "refund_cost_amount" DECIMAL(18, 4),
  "profit_amount" DECIMAL(18, 4),
  "status" "IdBusinessV2OrderStatus" NOT NULL DEFAULT 'draft',
  "status_changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "opened_at" TIMESTAMPTZ(6),
  "due_at" TIMESTAMPTZ(6),
  "idempotency_key" VARCHAR(160) NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "remark" TEXT,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),

  CONSTRAINT "id_business_v2_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_orders_received_amount_check"
    CHECK ("received_amount" >= 0),
  CONSTRAINT "id_business_v2_orders_platform_fee_amount_check"
    CHECK ("platform_fee_amount" >= 0),
  CONSTRAINT "id_business_v2_orders_account_cost_amount_check"
    CHECK ("account_cost_amount" >= 0),
  CONSTRAINT "id_business_v2_orders_balance_amount_check"
    CHECK ("balance_amount" >= 0),
  CONSTRAINT "id_business_v2_orders_balance_cost_amount_check"
    CHECK ("balance_cost_amount" >= 0),
  CONSTRAINT "id_business_v2_orders_refund_cost_amount_check"
    CHECK ("refund_cost_amount" IS NULL OR "refund_cost_amount" >= 0),
  CONSTRAINT "id_business_v2_orders_due_at_check"
    CHECK ("due_at" IS NULL OR ("opened_at" IS NOT NULL AND "due_at" > "opened_at")),
  CONSTRAINT "id_business_v2_orders_completed_evidence_check"
    CHECK (
      "status" NOT IN ('completed', 'refunded')
      OR (
        "account_id" IS NOT NULL
        AND "opened_at" IS NOT NULL
        AND "profit_amount" IS NOT NULL
      )
    ),
  CONSTRAINT "id_business_v2_orders_refund_evidence_check"
    CHECK ("status" <> 'refunded' OR "refund_cost_amount" IS NOT NULL)
);

CREATE TABLE "id_business_v2_account_locks" (
  "id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "service_option_id" UUID,
  "order_id" UUID NOT NULL,
  "lock_scope" "IdBusinessV2AccountLockScope" NOT NULL DEFAULT 'by_service',
  "status" "IdBusinessV2AccountLockStatus" NOT NULL DEFAULT 'active',
  "lock_token" VARCHAR(64) NOT NULL,
  "reason" TEXT,
  "locked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "ended_at" TIMESTAMPTZ(6),
  "end_reason" TEXT,
  "created_by_user_id" UUID,
  "ended_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "id_business_v2_account_locks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_account_locks_scope_check"
    CHECK (
      (
        "lock_scope" = 'by_service'
        AND "service_option_id" IS NOT NULL
      )
      OR
      (
        "lock_scope" = 'global'
        AND "service_option_id" IS NULL
      )
    ),
  CONSTRAINT "id_business_v2_account_locks_expiry_check"
    CHECK ("expires_at" > "locked_at"),
  CONSTRAINT "id_business_v2_account_locks_lifecycle_check"
    CHECK (
      (
        "status" = 'active'
        AND "ended_at" IS NULL
        AND "ended_by_user_id" IS NULL
      )
      OR
      (
        "status" IN ('released', 'expired')
        AND "ended_at" IS NOT NULL
      )
    )
);

CREATE TABLE "id_business_v2_activations" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "service_option_id" UUID NOT NULL,
  "opened_at" TIMESTAMPTZ(6) NOT NULL,
  "due_at" TIMESTAMPTZ(6),
  "status" "IdBusinessV2ActivationStatus" NOT NULL DEFAULT 'active',
  "status_changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "remark" TEXT,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "id_business_v2_activations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_activations_due_at_check"
    CHECK ("due_at" IS NULL OR "due_at" > "opened_at")
);

ALTER TABLE "id_business_v2_balance_ledger"
ADD COLUMN "order_id" UUID;

ALTER TABLE "id_business_v2_balance_ledger"
DROP CONSTRAINT "id_business_v2_balance_ledger_gift_card_required_check";

ALTER TABLE "id_business_v2_balance_ledger"
DROP CONSTRAINT "id_business_v2_balance_ledger_direction_check";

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
);

CREATE UNIQUE INDEX "id_business_v2_orders_order_no_key"
ON "id_business_v2_orders"("order_no");

CREATE UNIQUE INDEX "id_business_v2_orders_idempotency_key_key"
ON "id_business_v2_orders"("idempotency_key");

CREATE UNIQUE INDEX "id_business_v2_orders_platform_order_key"
ON "id_business_v2_orders"("settlement_platform_option_id", "platform_order_no");

CREATE INDEX "id_business_v2_orders_customer_id_idx"
ON "id_business_v2_orders"("customer_id");

CREATE INDEX "id_business_v2_orders_service_option_id_idx"
ON "id_business_v2_orders"("service_option_id");

CREATE INDEX "id_business_v2_orders_account_id_idx"
ON "id_business_v2_orders"("account_id");

CREATE INDEX "id_business_v2_orders_settlement_platform_option_id_idx"
ON "id_business_v2_orders"("settlement_platform_option_id");

CREATE INDEX "id_business_v2_orders_website_account_hash_idx"
ON "id_business_v2_orders"("website_account_hash");

CREATE INDEX "id_business_v2_orders_status_status_changed_at_idx"
ON "id_business_v2_orders"("status", "status_changed_at");

CREATE INDEX "id_business_v2_orders_opened_at_idx"
ON "id_business_v2_orders"("opened_at");

CREATE INDEX "id_business_v2_orders_due_at_idx"
ON "id_business_v2_orders"("due_at");

CREATE INDEX "id_business_v2_orders_sort_order_idx"
ON "id_business_v2_orders"("sort_order");

CREATE INDEX "id_business_v2_orders_created_by_user_id_idx"
ON "id_business_v2_orders"("created_by_user_id");

CREATE INDEX "id_business_v2_orders_deleted_at_idx"
ON "id_business_v2_orders"("deleted_at");

CREATE UNIQUE INDEX "id_business_v2_account_locks_lock_token_key"
ON "id_business_v2_account_locks"("lock_token");

CREATE UNIQUE INDEX "id_business_v2_account_locks_active_global_key"
ON "id_business_v2_account_locks"("account_id")
WHERE "status" = 'active' AND "lock_scope" = 'global';

CREATE UNIQUE INDEX "id_business_v2_account_locks_active_service_key"
ON "id_business_v2_account_locks"("account_id", "service_option_id")
WHERE "status" = 'active' AND "lock_scope" = 'by_service';

CREATE UNIQUE INDEX "id_business_v2_account_locks_active_order_key"
ON "id_business_v2_account_locks"("order_id")
WHERE "status" = 'active';

CREATE INDEX "id_business_v2_account_locks_account_id_status_idx"
ON "id_business_v2_account_locks"("account_id", "status");

CREATE INDEX "id_business_v2_account_locks_service_option_id_status_idx"
ON "id_business_v2_account_locks"("service_option_id", "status");

CREATE INDEX "id_business_v2_account_locks_order_id_status_idx"
ON "id_business_v2_account_locks"("order_id", "status");

CREATE INDEX "id_business_v2_account_locks_lock_scope_status_idx"
ON "id_business_v2_account_locks"("lock_scope", "status");

CREATE INDEX "id_business_v2_account_locks_expires_at_status_idx"
ON "id_business_v2_account_locks"("expires_at", "status");

CREATE INDEX "id_business_v2_account_locks_created_by_user_id_idx"
ON "id_business_v2_account_locks"("created_by_user_id");

CREATE INDEX "id_business_v2_account_locks_ended_by_user_id_idx"
ON "id_business_v2_account_locks"("ended_by_user_id");

CREATE UNIQUE INDEX "id_business_v2_activations_order_id_key"
ON "id_business_v2_activations"("order_id");

CREATE INDEX "id_business_v2_activations_customer_id_idx"
ON "id_business_v2_activations"("customer_id");

CREATE INDEX "id_business_v2_activations_account_id_idx"
ON "id_business_v2_activations"("account_id");

CREATE INDEX "id_business_v2_activations_service_option_id_idx"
ON "id_business_v2_activations"("service_option_id");

CREATE INDEX "id_business_v2_activations_status_due_at_idx"
ON "id_business_v2_activations"("status", "due_at");

CREATE INDEX "id_business_v2_activations_opened_at_idx"
ON "id_business_v2_activations"("opened_at");

CREATE INDEX "id_business_v2_activations_sort_order_idx"
ON "id_business_v2_activations"("sort_order");

CREATE INDEX "id_business_v2_activations_created_by_user_id_idx"
ON "id_business_v2_activations"("created_by_user_id");

CREATE UNIQUE INDEX "id_business_v2_balance_ledger_order_id_entry_type_key"
ON "id_business_v2_balance_ledger"("order_id", "entry_type");

CREATE INDEX "id_business_v2_balance_ledger_order_id_idx"
ON "id_business_v2_balance_ledger"("order_id");

ALTER TABLE "id_business_v2_orders"
ADD CONSTRAINT "id_business_v2_orders_customer_id_fkey"
FOREIGN KEY ("customer_id") REFERENCES "id_business_v2_customers"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_orders"
ADD CONSTRAINT "id_business_v2_orders_service_option_id_fkey"
FOREIGN KEY ("service_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_orders"
ADD CONSTRAINT "id_business_v2_orders_account_id_fkey"
FOREIGN KEY ("account_id") REFERENCES "id_business_v2_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_orders"
ADD CONSTRAINT "id_business_v2_orders_settlement_platform_option_id_fkey"
FOREIGN KEY ("settlement_platform_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_orders"
ADD CONSTRAINT "id_business_v2_orders_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_orders"
ADD CONSTRAINT "id_business_v2_orders_updated_by_user_id_fkey"
FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_account_locks"
ADD CONSTRAINT "id_business_v2_account_locks_account_id_fkey"
FOREIGN KEY ("account_id") REFERENCES "id_business_v2_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_account_locks"
ADD CONSTRAINT "id_business_v2_account_locks_service_option_id_fkey"
FOREIGN KEY ("service_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_account_locks"
ADD CONSTRAINT "id_business_v2_account_locks_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "id_business_v2_orders"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_account_locks"
ADD CONSTRAINT "id_business_v2_account_locks_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_account_locks"
ADD CONSTRAINT "id_business_v2_account_locks_ended_by_user_id_fkey"
FOREIGN KEY ("ended_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_activations"
ADD CONSTRAINT "id_business_v2_activations_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "id_business_v2_orders"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_activations"
ADD CONSTRAINT "id_business_v2_activations_customer_id_fkey"
FOREIGN KEY ("customer_id") REFERENCES "id_business_v2_customers"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_activations"
ADD CONSTRAINT "id_business_v2_activations_account_id_fkey"
FOREIGN KEY ("account_id") REFERENCES "id_business_v2_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_activations"
ADD CONSTRAINT "id_business_v2_activations_service_option_id_fkey"
FOREIGN KEY ("service_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_activations"
ADD CONSTRAINT "id_business_v2_activations_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_activations"
ADD CONSTRAINT "id_business_v2_activations_updated_by_user_id_fkey"
FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_balance_ledger"
ADD CONSTRAINT "id_business_v2_balance_ledger_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "id_business_v2_orders"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
