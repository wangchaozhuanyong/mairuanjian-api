CREATE TYPE "IdBusinessV2ExchangeRateRunStatus" AS ENUM (
  'running',
  'success',
  'failed'
);

CREATE TYPE "IdBusinessV2ExchangeRateTriggerType" AS ENUM (
  'manual',
  'scheduled',
  'system'
);

CREATE TYPE "IdBusinessV2OtcProvider" AS ENUM (
  'binance',
  'okx'
);

CREATE TYPE "IdBusinessV2OtcSide" AS ENUM (
  'merchant_buy',
  'merchant_sell'
);

CREATE TYPE "IdBusinessV2ExchangeRateErrorProvider" AS ENUM (
  'binance',
  'okx',
  'multiple',
  'system'
);

CREATE TABLE "id_business_v2_exchange_rate_runs" (
  "id" UUID NOT NULL,
  "status" "IdBusinessV2ExchangeRateRunStatus" NOT NULL DEFAULT 'running',
  "trigger_type" "IdBusinessV2ExchangeRateTriggerType" NOT NULL,
  "asset" VARCHAR(16) NOT NULL DEFAULT 'USDT',
  "fiat" VARCHAR(16) NOT NULL DEFAULT 'CNY',
  "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finished_at" TIMESTAMPTZ(6),
  "policy_min_completed_order_count" INTEGER,
  "policy_min_completion_rate" DECIMAL(9, 8),
  "policy_max_price_deviation_rate" DECIMAL(9, 8),
  "policy_min_valid_ads_per_side" INTEGER,
  "policy_decimal_places" INTEGER,
  "error_code" VARCHAR(120),
  "error_message" TEXT,
  "error_provider" "IdBusinessV2ExchangeRateErrorProvider",
  "error_side" "IdBusinessV2OtcSide",
  "error_retryable" BOOLEAN,
  "error_details" JSONB,
  "triggered_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "id_business_v2_exchange_rate_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_exchange_rate_runs_pair_check"
    CHECK ("asset" = 'USDT' AND "fiat" = 'CNY'),
  CONSTRAINT "id_business_v2_exchange_rate_runs_time_check"
    CHECK ("finished_at" IS NULL OR "finished_at" >= "started_at"),
  CONSTRAINT "id_business_v2_exchange_rate_runs_policy_check"
    CHECK (
      (
        "policy_min_completed_order_count" IS NULL
        AND "policy_min_completion_rate" IS NULL
        AND "policy_max_price_deviation_rate" IS NULL
        AND "policy_min_valid_ads_per_side" IS NULL
        AND "policy_decimal_places" IS NULL
      )
      OR (
        "policy_min_completed_order_count" = 10
        AND "policy_min_completion_rate" = 0.90000000
        AND "policy_max_price_deviation_rate" = 0.03000000
        AND "policy_min_valid_ads_per_side" = 3
        AND "policy_decimal_places" = 8
      )
    ),
  CONSTRAINT "id_business_v2_exchange_rate_runs_error_details_check"
    CHECK ("error_details" IS NULL OR jsonb_typeof("error_details") = 'object'),
  CONSTRAINT "id_business_v2_exchange_rate_runs_state_check"
    CHECK (
      (
        "status" = 'running'
        AND "finished_at" IS NULL
        AND "policy_min_completed_order_count" IS NULL
        AND "policy_min_completion_rate" IS NULL
        AND "policy_max_price_deviation_rate" IS NULL
        AND "policy_min_valid_ads_per_side" IS NULL
        AND "policy_decimal_places" IS NULL
        AND "error_code" IS NULL
        AND "error_message" IS NULL
        AND "error_provider" IS NULL
        AND "error_side" IS NULL
        AND "error_retryable" IS NULL
        AND "error_details" IS NULL
      )
      OR (
        "status" = 'success'
        AND "finished_at" IS NOT NULL
        AND "policy_min_completed_order_count" IS NOT NULL
        AND "policy_min_completion_rate" IS NOT NULL
        AND "policy_max_price_deviation_rate" IS NOT NULL
        AND "policy_min_valid_ads_per_side" IS NOT NULL
        AND "policy_decimal_places" IS NOT NULL
        AND "error_code" IS NULL
        AND "error_message" IS NULL
        AND "error_provider" IS NULL
        AND "error_side" IS NULL
        AND "error_retryable" IS NULL
        AND "error_details" IS NULL
      )
      OR (
        "status" = 'failed'
        AND "finished_at" IS NOT NULL
        AND "error_code" IS NOT NULL
        AND char_length(btrim("error_code")) BETWEEN 1 AND 120
        AND "error_message" IS NOT NULL
        AND char_length(btrim("error_message")) BETWEEN 1 AND 1000
        AND "error_provider" IS NOT NULL
        AND "error_retryable" IS NOT NULL
        AND "error_details" IS NOT NULL
      )
    )
);

CREATE TABLE "id_business_v2_exchange_rate_snapshots" (
  "id" UUID NOT NULL,
  "run_id" UUID NOT NULL,
  "asset" VARCHAR(16) NOT NULL,
  "fiat" VARCHAR(16) NOT NULL,
  "averaged_at" TIMESTAMPTZ(6) NOT NULL,
  "combined_merchant_buy_average_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "combined_merchant_sell_average_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "mid_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "id_business_v2_exchange_rate_snapshots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_exchange_rate_snapshots_pair_check"
    CHECK ("asset" = 'USDT' AND "fiat" = 'CNY'),
  CONSTRAINT "id_business_v2_exchange_rate_snapshots_rate_check"
    CHECK (
      "combined_merchant_buy_average_rate_to_rmb" > 0
      AND "combined_merchant_sell_average_rate_to_rmb" > 0
      AND "mid_rate_to_rmb" > 0
      AND "mid_rate_to_rmb" = ROUND(
        (
          "combined_merchant_buy_average_rate_to_rmb"
          + "combined_merchant_sell_average_rate_to_rmb"
        ) / 2,
        8
      )
    )
);

CREATE TABLE "id_business_v2_exchange_rate_provider_snapshots" (
  "id" UUID NOT NULL,
  "snapshot_id" UUID NOT NULL,
  "provider" "IdBusinessV2OtcProvider" NOT NULL,
  "side" "IdBusinessV2OtcSide" NOT NULL,
  "source_contract" VARCHAR(120) NOT NULL,
  "source_url" VARCHAR(2048) NOT NULL,
  "collected_at" TIMESTAMPTZ(6) NOT NULL,
  "received_ad_count" INTEGER NOT NULL,
  "collector_accepted_ad_count" INTEGER NOT NULL,
  "collector_rejected_ad_count" INTEGER NOT NULL,
  "valid_ad_count" INTEGER NOT NULL,
  "filtered_ad_count" INTEGER NOT NULL,
  "excluded_missing_tradable_amount" INTEGER NOT NULL,
  "excluded_non_positive_tradable" INTEGER NOT NULL,
  "excluded_missing_order_count" INTEGER NOT NULL,
  "excluded_low_order_count" INTEGER NOT NULL,
  "excluded_missing_completion_rate" INTEGER NOT NULL,
  "excluded_low_completion_rate" INTEGER NOT NULL,
  "excluded_price_outlier" INTEGER NOT NULL,
  "median_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "lowest_valid_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "highest_valid_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "average_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "id_business_v2_exchange_rate_provider_snapshots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_exchange_rate_provider_source_check"
    CHECK (
      (
        "provider" = 'binance'
        AND "source_contract" = 'binance-public-agent-ad-list-v1'
        AND "source_url" ~ '^https://www\.binance\.com/'
      )
      OR (
        "provider" = 'okx'
        AND "source_contract" = 'okx-public-trading-orders-books-v3'
        AND "source_url" ~ '^https://www\.okx\.com/'
      )
    ),
  CONSTRAINT "id_business_v2_exchange_rate_provider_counts_check"
    CHECK (
      "received_ad_count" >= 0
      AND "collector_accepted_ad_count" >= 0
      AND "collector_rejected_ad_count" >= 0
      AND "valid_ad_count" >= 3
      AND "filtered_ad_count" >= 0
      AND "received_ad_count" =
        "collector_accepted_ad_count" + "collector_rejected_ad_count"
      AND "collector_accepted_ad_count" = "valid_ad_count" + "filtered_ad_count"
      AND "filtered_ad_count" =
        "excluded_missing_tradable_amount"
        + "excluded_non_positive_tradable"
        + "excluded_missing_order_count"
        + "excluded_low_order_count"
        + "excluded_missing_completion_rate"
        + "excluded_low_completion_rate"
        + "excluded_price_outlier"
      AND "excluded_missing_tradable_amount" >= 0
      AND "excluded_non_positive_tradable" >= 0
      AND "excluded_missing_order_count" >= 0
      AND "excluded_low_order_count" >= 0
      AND "excluded_missing_completion_rate" >= 0
      AND "excluded_low_completion_rate" >= 0
      AND "excluded_price_outlier" >= 0
    ),
  CONSTRAINT "id_business_v2_exchange_rate_provider_rates_check"
    CHECK (
      "median_rate_to_rmb" > 0
      AND "lowest_valid_rate_to_rmb" > 0
      AND "highest_valid_rate_to_rmb" >= "lowest_valid_rate_to_rmb"
      AND "average_rate_to_rmb" >= "lowest_valid_rate_to_rmb"
      AND "average_rate_to_rmb" <= "highest_valid_rate_to_rmb"
      AND "median_rate_to_rmb" >= "lowest_valid_rate_to_rmb"
      AND "median_rate_to_rmb" <= "highest_valid_rate_to_rmb"
    )
);

CREATE TABLE "id_business_v2_exchange_rate_quote_samples" (
  "id" UUID NOT NULL,
  "provider_snapshot_id" UUID NOT NULL,
  "source_ad_id" VARCHAR(200) NOT NULL,
  "price_to_rmb" DECIMAL(18, 8) NOT NULL,
  "min_amount_rmb" DECIMAL(24, 8),
  "max_amount_rmb" DECIMAL(24, 8),
  "tradable_amount_usdt" DECIMAL(24, 8) NOT NULL,
  "payment_methods" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "merchant_type" VARCHAR(80) NOT NULL,
  "completed_order_count" INTEGER NOT NULL,
  "completion_rate" DECIMAL(9, 8) NOT NULL,
  "positive_review_rate" DECIMAL(9, 8),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "id_business_v2_exchange_rate_quote_samples_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_exchange_rate_quote_samples_source_check"
    CHECK (
      char_length(btrim("source_ad_id")) BETWEEN 1 AND 200
      AND char_length(btrim("merchant_type")) BETWEEN 1 AND 80
    ),
  CONSTRAINT "id_business_v2_exchange_rate_quote_samples_amount_check"
    CHECK (
      "price_to_rmb" > 0
      AND "tradable_amount_usdt" > 0
      AND ("min_amount_rmb" IS NULL OR "min_amount_rmb" > 0)
      AND ("max_amount_rmb" IS NULL OR "max_amount_rmb" > 0)
      AND (
        "min_amount_rmb" IS NULL
        OR "max_amount_rmb" IS NULL
        OR "max_amount_rmb" >= "min_amount_rmb"
      )
    ),
  CONSTRAINT "id_business_v2_exchange_rate_quote_samples_quality_check"
    CHECK (
      "completed_order_count" >= 10
      AND "completion_rate" >= 0.90000000
      AND "completion_rate" <= 1
      AND (
        "positive_review_rate" IS NULL
        OR (
          "positive_review_rate" >= 0
          AND "positive_review_rate" <= 1
        )
      )
    )
);

CREATE UNIQUE INDEX "id_business_v2_exchange_rate_snapshots_run_id_key"
ON "id_business_v2_exchange_rate_snapshots"("run_id");

CREATE INDEX "id_business_v2_exchange_rate_runs_status_started_at_idx"
ON "id_business_v2_exchange_rate_runs"("status", "started_at");

CREATE INDEX "id_business_v2_exchange_rate_runs_trigger_started_at_idx"
ON "id_business_v2_exchange_rate_runs"("trigger_type", "started_at");

CREATE INDEX "id_business_v2_exchange_rate_runs_triggered_by_user_id_idx"
ON "id_business_v2_exchange_rate_runs"("triggered_by_user_id");

CREATE INDEX "id_business_v2_exchange_rate_runs_created_at_idx"
ON "id_business_v2_exchange_rate_runs"("created_at");

CREATE INDEX "id_business_v2_exchange_rate_snapshots_averaged_at_idx"
ON "id_business_v2_exchange_rate_snapshots"("averaged_at");

CREATE INDEX "id_business_v2_exchange_rate_snapshots_created_at_idx"
ON "id_business_v2_exchange_rate_snapshots"("created_at");

CREATE UNIQUE INDEX "id_business_v2_exchange_rate_provider_snapshot_key"
ON "id_business_v2_exchange_rate_provider_snapshots"("snapshot_id", "provider", "side");

CREATE INDEX "id_business_v2_exchange_rate_provider_time_idx"
ON "id_business_v2_exchange_rate_provider_snapshots"("provider", "side", "collected_at");

CREATE INDEX "id_business_v2_exchange_rate_provider_created_at_idx"
ON "id_business_v2_exchange_rate_provider_snapshots"("created_at");

CREATE UNIQUE INDEX "id_business_v2_exchange_rate_quote_sample_key"
ON "id_business_v2_exchange_rate_quote_samples"("provider_snapshot_id", "source_ad_id");

CREATE INDEX "id_business_v2_exchange_rate_quote_sample_price_idx"
ON "id_business_v2_exchange_rate_quote_samples"("provider_snapshot_id", "price_to_rmb");

CREATE INDEX "id_business_v2_exchange_rate_quote_sample_created_at_idx"
ON "id_business_v2_exchange_rate_quote_samples"("created_at");

ALTER TABLE "id_business_v2_exchange_rate_runs"
ADD CONSTRAINT "id_business_v2_exchange_rate_runs_triggered_by_user_id_fkey"
FOREIGN KEY ("triggered_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_exchange_rate_snapshots"
ADD CONSTRAINT "id_business_v2_exchange_rate_snapshots_run_id_fkey"
FOREIGN KEY ("run_id") REFERENCES "id_business_v2_exchange_rate_runs"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_exchange_rate_provider_snapshots"
ADD CONSTRAINT "id_business_v2_exchange_rate_provider_snapshot_id_fkey"
FOREIGN KEY ("snapshot_id") REFERENCES "id_business_v2_exchange_rate_snapshots"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_exchange_rate_quote_samples"
ADD CONSTRAINT "id_business_v2_exchange_rate_quote_sample_snapshot_id_fkey"
FOREIGN KEY ("provider_snapshot_id") REFERENCES "id_business_v2_exchange_rate_provider_snapshots"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION "validate_id_business_v2_exchange_rate_run"("target_run_id" UUID)
RETURNS void AS $$
DECLARE
  run_record RECORD;
  snapshot_record RECORD;
  snapshot_count INTEGER;
  provider_count INTEGER;
  invalid_sample_count INTEGER;
BEGIN
  SELECT *
  INTO run_record
  FROM "id_business_v2_exchange_rate_runs"
  WHERE "id" = "target_run_id";

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COUNT(*)::int
  INTO snapshot_count
  FROM "id_business_v2_exchange_rate_snapshots"
  WHERE "run_id" = "target_run_id";

  IF run_record."status" = 'success' THEN
    IF snapshot_count <> 1 THEN
      RAISE EXCEPTION 'successful exchange-rate run requires exactly one snapshot';
    END IF;

    SELECT *
    INTO snapshot_record
    FROM "id_business_v2_exchange_rate_snapshots"
    WHERE "run_id" = "target_run_id";

    IF snapshot_record."averaged_at" < run_record."started_at"
      OR snapshot_record."averaged_at" > run_record."finished_at" THEN
      RAISE EXCEPTION 'exchange-rate snapshot timestamp is outside the run';
    END IF;

    SELECT COUNT(*)::int
    INTO provider_count
    FROM "id_business_v2_exchange_rate_provider_snapshots"
    WHERE "snapshot_id" = snapshot_record."id";

    IF provider_count <> 4 OR EXISTS (
      SELECT 1
      FROM (
        VALUES
          ('binance'::"IdBusinessV2OtcProvider", 'merchant_buy'::"IdBusinessV2OtcSide"),
          ('binance'::"IdBusinessV2OtcProvider", 'merchant_sell'::"IdBusinessV2OtcSide"),
          ('okx'::"IdBusinessV2OtcProvider", 'merchant_buy'::"IdBusinessV2OtcSide"),
          ('okx'::"IdBusinessV2OtcProvider", 'merchant_sell'::"IdBusinessV2OtcSide")
      ) AS required_pair("provider", "side")
      WHERE NOT EXISTS (
        SELECT 1
        FROM "id_business_v2_exchange_rate_provider_snapshots" provider_snapshot
        WHERE provider_snapshot."snapshot_id" = snapshot_record."id"
          AND provider_snapshot."provider" = required_pair."provider"
          AND provider_snapshot."side" = required_pair."side"
      )
    ) THEN
      RAISE EXCEPTION 'successful exchange-rate snapshot requires four provider-side records';
    END IF;

    SELECT COUNT(*)::int
    INTO invalid_sample_count
    FROM "id_business_v2_exchange_rate_provider_snapshots" provider_snapshot
    WHERE provider_snapshot."snapshot_id" = snapshot_record."id"
      AND provider_snapshot."valid_ad_count" <> (
        SELECT COUNT(*)::int
        FROM "id_business_v2_exchange_rate_quote_samples" sample
        WHERE sample."provider_snapshot_id" = provider_snapshot."id"
      );

    IF invalid_sample_count <> 0 THEN
      RAISE EXCEPTION 'exchange-rate valid sample counts do not reconcile';
    END IF;
  ELSIF snapshot_count <> 0 THEN
    RAISE EXCEPTION 'non-success exchange-rate run cannot own a snapshot';
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION "validate_id_business_v2_exchange_rate_run_trigger"()
RETURNS trigger AS $$
DECLARE
  target_run_id UUID;
BEGIN
  IF TG_TABLE_NAME = 'id_business_v2_exchange_rate_runs' THEN
    target_run_id := COALESCE(NEW."id", OLD."id");
  ELSIF TG_TABLE_NAME = 'id_business_v2_exchange_rate_snapshots' THEN
    target_run_id := COALESCE(NEW."run_id", OLD."run_id");
  ELSIF TG_TABLE_NAME = 'id_business_v2_exchange_rate_provider_snapshots' THEN
    SELECT "run_id"
    INTO target_run_id
    FROM "id_business_v2_exchange_rate_snapshots"
    WHERE "id" = COALESCE(NEW."snapshot_id", OLD."snapshot_id");
  ELSE
    SELECT snapshot."run_id"
    INTO target_run_id
    FROM "id_business_v2_exchange_rate_provider_snapshots" provider_snapshot
    JOIN "id_business_v2_exchange_rate_snapshots" snapshot
      ON snapshot."id" = provider_snapshot."snapshot_id"
    WHERE provider_snapshot."id" =
      COALESCE(NEW."provider_snapshot_id", OLD."provider_snapshot_id");
  END IF;

  IF target_run_id IS NOT NULL THEN
    PERFORM "validate_id_business_v2_exchange_rate_run"(target_run_id);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "id_business_v2_exchange_rate_run_validate"
AFTER INSERT OR UPDATE ON "id_business_v2_exchange_rate_runs"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "validate_id_business_v2_exchange_rate_run_trigger"();

CREATE CONSTRAINT TRIGGER "id_business_v2_exchange_rate_snapshot_validate"
AFTER INSERT OR UPDATE OR DELETE ON "id_business_v2_exchange_rate_snapshots"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "validate_id_business_v2_exchange_rate_run_trigger"();

CREATE CONSTRAINT TRIGGER "id_business_v2_exchange_rate_provider_validate"
AFTER INSERT OR UPDATE OR DELETE ON "id_business_v2_exchange_rate_provider_snapshots"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "validate_id_business_v2_exchange_rate_run_trigger"();

CREATE CONSTRAINT TRIGGER "id_business_v2_exchange_rate_sample_validate"
AFTER INSERT OR UPDATE OR DELETE ON "id_business_v2_exchange_rate_quote_samples"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "validate_id_business_v2_exchange_rate_run_trigger"();

CREATE OR REPLACE FUNCTION "protect_id_business_v2_exchange_rate_run"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'exchange-rate runs are immutable';
  END IF;

  IF OLD."status" <> 'running' THEN
    RAISE EXCEPTION 'finished exchange-rate runs are immutable';
  END IF;

  IF NEW."status" = 'running'
    OR NEW."id" <> OLD."id"
    OR NEW."trigger_type" <> OLD."trigger_type"
    OR NEW."asset" <> OLD."asset"
    OR NEW."fiat" <> OLD."fiat"
    OR NEW."started_at" <> OLD."started_at"
    OR NEW."triggered_by_user_id" IS DISTINCT FROM OLD."triggered_by_user_id"
    OR NEW."created_at" <> OLD."created_at" THEN
    RAISE EXCEPTION 'exchange-rate run identity cannot be changed';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "id_business_v2_exchange_rate_run_immutable"
BEFORE UPDATE OR DELETE ON "id_business_v2_exchange_rate_runs"
FOR EACH ROW EXECUTE FUNCTION "protect_id_business_v2_exchange_rate_run"();

CREATE OR REPLACE FUNCTION "protect_id_business_v2_exchange_rate_evidence"()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'exchange-rate snapshot evidence is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "id_business_v2_exchange_rate_snapshot_immutable"
BEFORE UPDATE OR DELETE ON "id_business_v2_exchange_rate_snapshots"
FOR EACH ROW EXECUTE FUNCTION "protect_id_business_v2_exchange_rate_evidence"();

CREATE TRIGGER "id_business_v2_exchange_rate_provider_immutable"
BEFORE UPDATE OR DELETE ON "id_business_v2_exchange_rate_provider_snapshots"
FOR EACH ROW EXECUTE FUNCTION "protect_id_business_v2_exchange_rate_evidence"();

CREATE TRIGGER "id_business_v2_exchange_rate_sample_immutable"
BEFORE UPDATE OR DELETE ON "id_business_v2_exchange_rate_quote_samples"
FOR EACH ROW EXECUTE FUNCTION "protect_id_business_v2_exchange_rate_evidence"();
