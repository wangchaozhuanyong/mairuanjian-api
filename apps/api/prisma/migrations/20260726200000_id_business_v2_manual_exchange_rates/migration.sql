CREATE TABLE "id_business_v2_exchange_rate_entries" (
  "id" UUID NOT NULL,
  "binance_merchant_buy_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "binance_merchant_sell_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "okx_merchant_buy_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "okx_merchant_sell_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "combined_merchant_buy_average_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "combined_merchant_sell_average_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "mid_rate_to_rmb" DECIMAL(18, 8) NOT NULL,
  "recorded_at" TIMESTAMPTZ(6) NOT NULL,
  "remark" TEXT,
  "created_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "id_business_v2_exchange_rate_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_exchange_rate_entries_rates_check"
    CHECK (
      "binance_merchant_buy_rate_to_rmb" > 0
      AND "binance_merchant_sell_rate_to_rmb" > 0
      AND "okx_merchant_buy_rate_to_rmb" > 0
      AND "okx_merchant_sell_rate_to_rmb" > 0
      AND "combined_merchant_buy_average_rate_to_rmb" = ROUND(
        (
          "binance_merchant_buy_rate_to_rmb"
          + "okx_merchant_buy_rate_to_rmb"
        ) / 2,
        8
      )
      AND "combined_merchant_sell_average_rate_to_rmb" = ROUND(
        (
          "binance_merchant_sell_rate_to_rmb"
          + "okx_merchant_sell_rate_to_rmb"
        ) / 2,
        8
      )
      AND "mid_rate_to_rmb" = ROUND(
        (
          "combined_merchant_buy_average_rate_to_rmb"
          + "combined_merchant_sell_average_rate_to_rmb"
        ) / 2,
        8
      )
    ),
  CONSTRAINT "id_business_v2_exchange_rate_entries_remark_check"
    CHECK (
      "remark" IS NULL
      OR char_length("remark") BETWEEN 1 AND 2000
    )
);

CREATE INDEX "id_business_v2_exchange_rate_entries_recorded_at_idx"
ON "id_business_v2_exchange_rate_entries"("recorded_at");

CREATE INDEX "id_business_v2_exchange_rate_entries_created_by_user_id_idx"
ON "id_business_v2_exchange_rate_entries"("created_by_user_id");

CREATE INDEX "id_business_v2_exchange_rate_entries_created_at_idx"
ON "id_business_v2_exchange_rate_entries"("created_at");

ALTER TABLE "id_business_v2_exchange_rate_entries"
ADD CONSTRAINT "id_business_v2_exchange_rate_entries_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION "protect_id_business_v2_exchange_rate_entry"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND right(current_database(), 11) = '_acceptance' THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'V2 manual exchange-rate entry is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "id_business_v2_exchange_rate_entry_immutable"
BEFORE UPDATE OR DELETE ON "id_business_v2_exchange_rate_entries"
FOR EACH ROW EXECUTE FUNCTION "protect_id_business_v2_exchange_rate_entry"();

INSERT INTO "permissions" ("id", "name", "code", "module", "action")
VALUES (
  '27060000-0000-4000-8000-000000000003',
  '录入 V2 手工汇率',
  'apple.exchange_rate.create',
  'apple.exchange_rate',
  'create'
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
  ON permission."code" = 'apple.exchange_rate.create'
WHERE role."code" = 'operation'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

DELETE FROM "role_permissions"
WHERE "permission_id" IN (
  SELECT "id"
  FROM "permissions"
  WHERE "code" = 'apple.exchange_rate.collect'
);

DELETE FROM "permissions"
WHERE "code" = 'apple.exchange_rate.collect';
