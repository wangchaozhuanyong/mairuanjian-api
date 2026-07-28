ALTER TABLE "id_business_v2_exchange_rate_runs"
ADD COLUMN "target_amount_rmb" DECIMAL(18, 2);

ALTER TABLE "id_business_v2_exchange_rate_runs"
ADD CONSTRAINT "id_business_v2_exchange_rate_runs_target_amount_check"
CHECK ("target_amount_rmb" IS NULL OR "target_amount_rmb" > 0);

ALTER TABLE "id_business_v2_exchange_rate_provider_snapshots"
DROP CONSTRAINT "id_business_v2_exchange_rate_provider_source_check";

ALTER TABLE "id_business_v2_exchange_rate_provider_snapshots"
ADD CONSTRAINT "id_business_v2_exchange_rate_provider_source_check"
CHECK (
  (
    "provider" = 'binance'
    AND (
      (
        "source_contract" = 'binance-public-agent-ad-list-v1'
        AND "source_url" ~ '^https://www\.binance\.com/'
      )
      OR (
        "source_contract" = 'binance-p2p-friendly-adv-search-v2'
        AND "source_url" ~ '^https://p2p\.binance\.com/'
      )
    )
  )
  OR (
    "provider" = 'okx'
    AND "source_contract" = 'okx-public-trading-orders-books-v3'
    AND "source_url" ~ '^https://www\.okx\.com/'
  )
);

CREATE TABLE "id_business_v2_exchange_rate_settings" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "auto_enabled" BOOLEAN NOT NULL DEFAULT true,
  "interval_minutes" INTEGER NOT NULL DEFAULT 15,
  "target_amount_rmb" DECIMAL(18, 2) NOT NULL DEFAULT 5000,
  "next_run_at" TIMESTAMPTZ(6),
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "id_business_v2_exchange_rate_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_exchange_rate_settings_singleton_check" CHECK ("id" = 1),
  CONSTRAINT "id_business_v2_exchange_rate_settings_interval_check"
    CHECK ("interval_minutes" IN (5, 15, 30, 60, 180, 360, 720, 1440)),
  CONSTRAINT "id_business_v2_exchange_rate_settings_target_check"
    CHECK ("target_amount_rmb" > 0 AND "target_amount_rmb" <= 1000000),
  CONSTRAINT "id_business_v2_exchange_rate_settings_schedule_check"
    CHECK (
      ("auto_enabled" = true AND "next_run_at" IS NOT NULL)
      OR ("auto_enabled" = false AND "next_run_at" IS NULL)
    )
);

CREATE INDEX "id_business_v2_exchange_rate_settings_next_run_at_idx"
ON "id_business_v2_exchange_rate_settings"("next_run_at");

CREATE INDEX "id_business_v2_exchange_rate_settings_updated_by_user_id_idx"
ON "id_business_v2_exchange_rate_settings"("updated_by_user_id");

ALTER TABLE "id_business_v2_exchange_rate_settings"
ADD CONSTRAINT "id_business_v2_exchange_rate_settings_updated_by_user_id_fkey"
FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "id_business_v2_exchange_rate_settings" (
  "id",
  "auto_enabled",
  "interval_minutes",
  "target_amount_rmb",
  "next_run_at",
  "updated_at"
)
VALUES (1, true, 15, 5000, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "id_business_v2_gift_cards"
ADD COLUMN "exchange_rate_source" VARCHAR(40) NOT NULL DEFAULT 'manual_input',
ADD COLUMN "exchange_rate_snapshot_id" UUID,
ADD COLUMN "exchange_rate_prefilled_value" DECIMAL(18, 8),
ADD COLUMN "exchange_rate_was_overridden" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "id_business_v2_gift_cards"
ADD CONSTRAINT "id_business_v2_gift_cards_exchange_rate_source_check"
CHECK (
  (
    "exchange_rate_source" = 'manual_input'
    AND "exchange_rate_snapshot_id" IS NULL
    AND "exchange_rate_prefilled_value" IS NULL
    AND "exchange_rate_was_overridden" = false
  )
  OR (
    "exchange_rate_source" = 'automatic_snapshot'
    AND "exchange_rate_snapshot_id" IS NOT NULL
    AND "exchange_rate_prefilled_value" > 0
  )
);

CREATE INDEX "id_business_v2_gift_cards_exchange_rate_snapshot_id_idx"
ON "id_business_v2_gift_cards"("exchange_rate_snapshot_id");

ALTER TABLE "id_business_v2_gift_cards"
ADD CONSTRAINT "id_business_v2_gift_cards_exchange_rate_snapshot_id_fkey"
FOREIGN KEY ("exchange_rate_snapshot_id")
REFERENCES "id_business_v2_exchange_rate_snapshots"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "permissions" ("id", "name", "code", "module", "action")
VALUES
  (
    '27060000-0000-4000-8000-000000000002',
    '执行 V2 汇率采集',
    'apple.exchange_rate.collect',
    'apple.exchange_rate',
    'collect'
  ),
  (
    '27060000-0000-4000-8000-000000000004',
    '管理 V2 汇率采集设置',
    'apple.exchange_rate.manage',
    'apple.exchange_rate',
    'manage'
  )
ON CONFLICT ("code") DO UPDATE
SET
  "name" = EXCLUDED."name",
  "module" = EXCLUDED."module",
  "action" = EXCLUDED."action";

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role."id", permission."id"
FROM "roles" role
JOIN "permissions" permission
  ON permission."code" = 'apple.exchange_rate.collect'
WHERE role."code" = 'operation'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
