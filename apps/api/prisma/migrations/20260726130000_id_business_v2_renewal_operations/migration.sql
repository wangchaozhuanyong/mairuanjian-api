ALTER TYPE "IdBusinessV2OrderStatus"
ADD VALUE 'waiting_external' AFTER 'pending';

CREATE TYPE "IdBusinessV2RenewalOperationType" AS ENUM (
  'open',
  'cancel'
);

CREATE TYPE "IdBusinessV2RenewalOperationStatus" AS ENUM (
  'waiting_worker',
  'processing',
  'waiting_verification',
  'waiting_manual',
  'external_succeeded_pending_settlement',
  'completed',
  'failed',
  'cancelled'
);

CREATE TABLE "id_business_v2_renewal_operations" (
  "id" UUID NOT NULL,
  "source_activation_id" UUID NOT NULL,
  "target_order_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "operation_type" "IdBusinessV2RenewalOperationType" NOT NULL,
  "status" "IdBusinessV2RenewalOperationStatus" NOT NULL DEFAULT 'waiting_worker',
  "idempotency_key" VARCHAR(160) NOT NULL,
  "request_fingerprint" VARCHAR(64) NOT NULL,
  "apple_official_executed" BOOLEAN NOT NULL DEFAULT false,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "id_business_v2_renewal_operations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_renewal_operations_waiting_evidence_check"
    CHECK (
      "status" NOT IN (
        'waiting_worker',
        'processing',
        'waiting_verification',
        'waiting_manual',
        'failed',
        'cancelled'
      )
      OR "apple_official_executed" = false
    ),
  CONSTRAINT "id_business_v2_renewal_operations_completion_evidence_check"
    CHECK ("status" <> 'completed' OR "apple_official_executed" = true)
);

CREATE UNIQUE INDEX "id_business_v2_renewal_operations_target_order_id_key"
ON "id_business_v2_renewal_operations"("target_order_id");

CREATE UNIQUE INDEX "id_business_v2_renewal_operations_idempotency_key_key"
ON "id_business_v2_renewal_operations"("idempotency_key");

CREATE UNIQUE INDEX "id_business_v2_renewal_operations_source_type_key"
ON "id_business_v2_renewal_operations"("source_activation_id", "operation_type");

CREATE UNIQUE INDEX "id_business_v2_renewal_operations_active_account_key"
ON "id_business_v2_renewal_operations"("account_id")
WHERE "status" IN (
  'waiting_worker',
  'processing',
  'waiting_verification',
  'waiting_manual',
  'external_succeeded_pending_settlement'
);

CREATE INDEX "id_business_v2_renewal_operations_account_id_status_idx"
ON "id_business_v2_renewal_operations"("account_id", "status");

CREATE INDEX "id_business_v2_renewal_operations_status_created_at_idx"
ON "id_business_v2_renewal_operations"("status", "created_at");

CREATE INDEX "id_business_v2_renewal_operations_created_by_user_id_idx"
ON "id_business_v2_renewal_operations"("created_by_user_id");

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_source_activation_id_fkey"
FOREIGN KEY ("source_activation_id") REFERENCES "id_business_v2_activations"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_target_order_id_fkey"
FOREIGN KEY ("target_order_id") REFERENCES "id_business_v2_orders"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_account_id_fkey"
FOREIGN KEY ("account_id") REFERENCES "id_business_v2_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_updated_by_user_id_fkey"
FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
