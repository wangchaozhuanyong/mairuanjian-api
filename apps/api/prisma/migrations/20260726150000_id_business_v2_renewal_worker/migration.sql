ALTER TABLE "id_business_v2_renewal_operations"
ADD COLUMN "gift_card_id" UUID,
ADD COLUMN "worker_attempt_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "worker_started_at" TIMESTAMPTZ(6),
ADD COLUMN "worker_finished_at" TIMESTAMPTZ(6),
ADD COLUMN "worker_config_fingerprint" VARCHAR(80),
ADD COLUMN "worker_error_code" VARCHAR(120),
ADD COLUMN "worker_message" TEXT,
ADD COLUMN "worker_result_payload" JSONB;

UPDATE "id_business_v2_renewal_operations"
SET
  "status" = 'waiting_manual',
  "apple_official_executed" = false,
  "worker_finished_at" = "updated_at",
  "worker_error_code" = 'legacy_success_without_worker_evidence',
  "worker_message" = '历史记录缺少 Apple Worker 原始证据，已转人工核对'
WHERE "status" IN ('external_succeeded_pending_settlement', 'completed');

UPDATE "id_business_v2_renewal_operations"
SET
  "worker_started_at" = "updated_at",
  "worker_finished_at" = NULL
WHERE "status" = 'processing';

UPDATE "id_business_v2_renewal_operations"
SET
  "worker_started_at" = NULL,
  "worker_finished_at" = NULL
WHERE "status" = 'waiting_worker';

UPDATE "id_business_v2_renewal_operations"
SET "worker_finished_at" = "updated_at"
WHERE
  "status" NOT IN ('waiting_worker', 'processing')
  AND "worker_finished_at" IS NULL;

DROP INDEX "id_business_v2_renewal_operations_source_type_key";

CREATE UNIQUE INDEX "id_business_v2_renewal_operations_source_type_key"
ON "id_business_v2_renewal_operations"("source_activation_id", "operation_type")
WHERE "operation_type" IN ('open', 'cancel');

CREATE UNIQUE INDEX "id_business_v2_renewal_operations_gift_card_id_key"
ON "id_business_v2_renewal_operations"("gift_card_id");

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_gift_card_id_fkey"
FOREIGN KEY ("gift_card_id") REFERENCES "id_business_v2_gift_cards"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_renewal_operations"
DROP CONSTRAINT "id_business_v2_renewal_operations_target_type_check";

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_target_type_check"
CHECK (
  (
    "operation_type" = 'topup'
    AND "target_order_id" IS NULL
    AND "gift_card_id" IS NOT NULL
    AND "request_reason" IS NULL
  )
  OR (
    "operation_type" = 'open'
    AND "target_order_id" IS NOT NULL
    AND "gift_card_id" IS NULL
    AND "request_reason" IS NULL
  )
  OR (
    "operation_type" = 'cancel'
    AND "target_order_id" IS NULL
    AND "gift_card_id" IS NULL
  )
);

ALTER TABLE "id_business_v2_renewal_operations"
DROP CONSTRAINT "id_business_v2_renewal_operations_waiting_evidence_check";

ALTER TABLE "id_business_v2_renewal_operations"
DROP CONSTRAINT "id_business_v2_renewal_operations_completion_evidence_check";

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_execution_state_check"
CHECK (
  (
    "status" IN ('external_succeeded_pending_settlement', 'completed')
    AND "apple_official_executed" = true
  )
  OR (
    "status" IN (
      'waiting_worker',
      'processing',
      'waiting_verification',
      'waiting_manual',
      'failed',
      'cancelled'
    )
    AND "apple_official_executed" = false
  )
);

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_worker_attempt_check"
CHECK ("worker_attempt_count" >= 0);

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_worker_timestamps_check"
CHECK (
  (
    "status" = 'waiting_worker'
    AND "worker_started_at" IS NULL
    AND "worker_finished_at" IS NULL
  )
  OR (
    "status" = 'processing'
    AND "worker_started_at" IS NOT NULL
    AND "worker_finished_at" IS NULL
  )
  OR (
    "status" NOT IN ('waiting_worker', 'processing')
    AND "worker_finished_at" IS NOT NULL
  )
);

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_success_payload_check"
CHECK (
  "status" NOT IN ('external_succeeded_pending_settlement', 'completed')
  OR (
    "worker_config_fingerprint" IS NOT NULL
    AND "worker_result_payload" IS NOT NULL
    AND jsonb_typeof("worker_result_payload") = 'object'
    AND "worker_result_payload" ->> 'workerStatus' = 'success'
    AND "worker_result_payload" ->> 'taskType' = CASE "operation_type"
      WHEN 'topup' THEN 'topup'
      WHEN 'open' THEN 'open_subscription'
      WHEN 'cancel' THEN 'cancel_subscription'
    END
    AND jsonb_typeof("worker_result_payload" -> 'applePageEvidence') = 'object'
    AND "worker_result_payload" -> 'applePageEvidence' ->> 'actionType' =
      "worker_result_payload" ->> 'taskType'
    AND "worker_result_payload" -> 'applePageEvidence' ->> 'pageUrl'
      ~* '^https://([a-z0-9-]+\.)*apple\.com(/|$)'
    AND "worker_result_payload" -> 'applePageEvidence' ->> 'resultState' = 'completed'
    AND NULLIF(
      btrim("worker_result_payload" -> 'applePageEvidence' ->> 'completedAt'),
      ''
    ) IS NOT NULL
  )
);
