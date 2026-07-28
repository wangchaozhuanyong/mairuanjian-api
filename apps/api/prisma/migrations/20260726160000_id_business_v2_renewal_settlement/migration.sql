CREATE TYPE "IdBusinessV2AutoRenewalStatus" AS ENUM (
  'unknown',
  'enabled',
  'disabled'
);

CREATE TYPE "IdBusinessV2RenewalFailureResolution" AS ENUM (
  'open_released',
  'cancel_released',
  'topup_reversed'
);

CREATE TYPE "IdBusinessV2AppleActionType" AS ENUM (
  'topup',
  'open_subscription',
  'cancel_subscription'
);

ALTER TABLE "id_business_v2_activations"
ADD COLUMN "auto_renewal_status" "IdBusinessV2AutoRenewalStatus" NOT NULL DEFAULT 'unknown',
ADD COLUMN "auto_renewal_changed_at" TIMESTAMPTZ(6);

ALTER TABLE "id_business_v2_renewal_operations"
ADD COLUMN "settlement_attempt_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "settlement_started_at" TIMESTAMPTZ(6),
ADD COLUMN "settlement_finished_at" TIMESTAMPTZ(6),
ADD COLUMN "settlement_error_code" VARCHAR(120),
ADD COLUMN "settlement_message" TEXT,
ADD COLUMN "settled_at" TIMESTAMPTZ(6),
ADD COLUMN "failure_resolution" "IdBusinessV2RenewalFailureResolution",
ADD COLUMN "failure_resolution_reason" TEXT,
ADD COLUMN "failure_resolution_idempotency_key" VARCHAR(160),
ADD COLUMN "failure_resolved_at" TIMESTAMPTZ(6),
ADD COLUMN "failure_resolved_by_user_id" UUID;

UPDATE "id_business_v2_renewal_operations"
SET
  "status" = 'external_succeeded_pending_settlement',
  "settled_at" = NULL,
  "settlement_message" = '历史完成记录缺少 V2607 不可变证据，已退回待结算',
  "updated_at" = CURRENT_TIMESTAMP
WHERE "status" = 'completed';

UPDATE "id_business_v2_renewal_operations"
SET
  "failure_resolution" = CASE "operation_type"
    WHEN 'topup' THEN 'topup_reversed'::"IdBusinessV2RenewalFailureResolution"
    WHEN 'open' THEN 'open_released'::"IdBusinessV2RenewalFailureResolution"
    ELSE 'cancel_released'::"IdBusinessV2RenewalFailureResolution"
  END,
  "failure_resolution_reason" = '历史取消记录迁移',
  "failure_resolution_idempotency_key" = 'renewal_failure_legacy:' || "id"::text,
  "failure_resolved_at" = COALESCE("worker_finished_at", "updated_at")
WHERE "status" = 'cancelled';

CREATE TABLE "id_business_v2_renewal_evidence" (
  "id" UUID NOT NULL,
  "operation_id" UUID NOT NULL,
  "action_type" "IdBusinessV2AppleActionType" NOT NULL,
  "page_url" VARCHAR(2048) NOT NULL,
  "page_title" VARCHAR(240),
  "evidence_summary" VARCHAR(500) NOT NULL,
  "completed_at" TIMESTAMPTZ(6) NOT NULL,
  "worker_config_fingerprint" VARCHAR(80) NOT NULL,
  "payload_hash" VARCHAR(64) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "id_business_v2_renewal_evidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_renewal_evidence_page_url_check"
    CHECK ("page_url" ~* '^https://([a-z0-9-]+\.)*apple\.com(/|$)'),
  CONSTRAINT "id_business_v2_renewal_evidence_summary_check"
    CHECK (char_length(btrim("evidence_summary")) BETWEEN 1 AND 500),
  CONSTRAINT "id_business_v2_renewal_evidence_fingerprint_check"
    CHECK (char_length(btrim("worker_config_fingerprint")) BETWEEN 1 AND 80),
  CONSTRAINT "id_business_v2_renewal_evidence_payload_hash_check"
    CHECK ("payload_hash" ~ '^[0-9a-f]{64}$')
);

CREATE UNIQUE INDEX "id_business_v2_renewal_evidence_operation_id_key"
ON "id_business_v2_renewal_evidence"("operation_id");

CREATE INDEX "id_business_v2_renewal_evidence_action_type_completed_at_idx"
ON "id_business_v2_renewal_evidence"("action_type", "completed_at");

CREATE INDEX "id_business_v2_renewal_evidence_created_at_idx"
ON "id_business_v2_renewal_evidence"("created_at");

CREATE UNIQUE INDEX "id_business_v2_renewal_operations_failure_resolution_key"
ON "id_business_v2_renewal_operations"("failure_resolution_idempotency_key");

CREATE INDEX "id_business_v2_renewal_operations_failure_resolved_by_user_id_idx"
ON "id_business_v2_renewal_operations"("failure_resolved_by_user_id");

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_settlement_attempt_check"
CHECK ("settlement_attempt_count" >= 0);

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_settlement_metadata_check"
CHECK (
  (
    "settlement_attempt_count" = 0
    AND "settlement_started_at" IS NULL
    AND "settlement_finished_at" IS NULL
    AND "settlement_error_code" IS NULL
  )
  OR (
    "settlement_attempt_count" > 0
    AND "settlement_started_at" IS NOT NULL
    AND "settlement_finished_at" IS NOT NULL
    AND (
      (
        "settlement_error_code" IS NULL
        AND "settlement_message" IS NOT NULL
      )
      OR (
        "settlement_error_code" IS NOT NULL
        AND "settlement_message" IS NOT NULL
      )
    )
  )
);

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_resolution_state_check"
CHECK (
  (
    "status" = 'completed'
    AND "settled_at" IS NOT NULL
    AND "settlement_attempt_count" > 0
    AND "settlement_error_code" IS NULL
    AND "failure_resolution" IS NULL
    AND "failure_resolution_reason" IS NULL
    AND "failure_resolution_idempotency_key" IS NULL
    AND "failure_resolved_at" IS NULL
    AND "failure_resolved_by_user_id" IS NULL
  )
  OR (
    "status" = 'external_succeeded_pending_settlement'
    AND "settled_at" IS NULL
    AND "failure_resolution" IS NULL
    AND "failure_resolution_reason" IS NULL
    AND "failure_resolution_idempotency_key" IS NULL
    AND "failure_resolved_at" IS NULL
    AND "failure_resolved_by_user_id" IS NULL
  )
  OR (
    "status" = 'cancelled'
    AND "settled_at" IS NULL
    AND "settlement_attempt_count" = 0
    AND "failure_resolution" IS NOT NULL
    AND char_length(btrim("failure_resolution_reason")) BETWEEN 2 AND 500
    AND "failure_resolution_idempotency_key" IS NOT NULL
    AND "failure_resolved_at" IS NOT NULL
  )
  OR (
    "status" NOT IN (
      'completed',
      'external_succeeded_pending_settlement',
      'cancelled'
    )
    AND "settled_at" IS NULL
    AND "settlement_attempt_count" = 0
    AND "settlement_started_at" IS NULL
    AND "settlement_finished_at" IS NULL
    AND "settlement_error_code" IS NULL
    AND "settlement_message" IS NULL
    AND "failure_resolution" IS NULL
    AND "failure_resolution_reason" IS NULL
    AND "failure_resolution_idempotency_key" IS NULL
    AND "failure_resolved_at" IS NULL
    AND "failure_resolved_by_user_id" IS NULL
  )
);

ALTER TABLE "id_business_v2_activations"
ADD CONSTRAINT "id_business_v2_activations_auto_renewal_check"
CHECK (
  (
    "auto_renewal_status" = 'unknown'
    AND "auto_renewal_changed_at" IS NULL
  )
  OR (
    "auto_renewal_status" IN ('enabled', 'disabled')
    AND "auto_renewal_changed_at" IS NOT NULL
  )
);

ALTER TABLE "id_business_v2_renewal_evidence"
ADD CONSTRAINT "id_business_v2_renewal_evidence_operation_id_fkey"
FOREIGN KEY ("operation_id") REFERENCES "id_business_v2_renewal_operations"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_failure_resolved_by_user_id_fkey"
FOREIGN KEY ("failure_resolved_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION "validate_id_business_v2_renewal_evidence"()
RETURNS trigger AS $$
DECLARE
  operation_record RECORD;
  expected_action "IdBusinessV2AppleActionType";
BEGIN
  SELECT
    "operation_type",
    "status",
    "apple_official_executed",
    "worker_config_fingerprint"
  INTO operation_record
  FROM "id_business_v2_renewal_operations"
  WHERE "id" = NEW."operation_id"
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'renewal operation does not exist';
  END IF;

  expected_action := CASE operation_record."operation_type"
    WHEN 'topup' THEN 'topup'::"IdBusinessV2AppleActionType"
    WHEN 'open' THEN 'open_subscription'::"IdBusinessV2AppleActionType"
    ELSE 'cancel_subscription'::"IdBusinessV2AppleActionType"
  END;

  IF operation_record."status" <> 'external_succeeded_pending_settlement'
    OR operation_record."apple_official_executed" <> true THEN
    RAISE EXCEPTION 'renewal operation is not ready for evidence';
  END IF;

  IF NEW."action_type" <> expected_action THEN
    RAISE EXCEPTION 'renewal evidence action does not match operation';
  END IF;

  IF NEW."worker_config_fingerprint" <> operation_record."worker_config_fingerprint" THEN
    RAISE EXCEPTION 'renewal evidence worker configuration does not match operation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "id_business_v2_renewal_evidence_validate_insert"
BEFORE INSERT ON "id_business_v2_renewal_evidence"
FOR EACH ROW EXECUTE FUNCTION "validate_id_business_v2_renewal_evidence"();

CREATE OR REPLACE FUNCTION "protect_id_business_v2_renewal_evidence"()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'renewal evidence is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "id_business_v2_renewal_evidence_immutable"
BEFORE UPDATE OR DELETE ON "id_business_v2_renewal_evidence"
FOR EACH ROW EXECUTE FUNCTION "protect_id_business_v2_renewal_evidence"();

CREATE OR REPLACE FUNCTION "validate_id_business_v2_renewal_completion"()
RETURNS trigger AS $$
DECLARE
  evidence_exists BOOLEAN;
BEGIN
  IF NEW."status" = 'completed' AND OLD."status" <> 'completed' THEN
    SELECT EXISTS (
      SELECT 1
      FROM "id_business_v2_renewal_evidence"
      WHERE "operation_id" = NEW."id"
    ) INTO evidence_exists;

    IF evidence_exists <> true THEN
      RAISE EXCEPTION 'completed renewal operation requires immutable Apple evidence';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "id_business_v2_renewal_operation_validate_completion"
BEFORE UPDATE ON "id_business_v2_renewal_operations"
FOR EACH ROW EXECUTE FUNCTION "validate_id_business_v2_renewal_completion"();
