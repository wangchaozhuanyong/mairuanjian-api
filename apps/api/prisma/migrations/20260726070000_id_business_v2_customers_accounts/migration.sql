CREATE TYPE "IdBusinessV2RecordStatus" AS ENUM ('active', 'disabled');

CREATE TABLE "id_business_v2_customers" (
  "id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "phone_encrypted" TEXT,
  "phone_hash" VARCHAR(64),
  "phone_masked" VARCHAR(80),
  "phone_tail" VARCHAR(8),
  "wechat" VARCHAR(120),
  "source_option_id" UUID,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "record_status" "IdBusinessV2RecordStatus" NOT NULL DEFAULT 'active',
  "remark" TEXT,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),

  CONSTRAINT "id_business_v2_customers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "id_business_v2_customer_tags" (
  "customer_id" UUID NOT NULL,
  "option_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "id_business_v2_customer_tags_pkey" PRIMARY KEY ("customer_id", "option_id")
);

CREATE TABLE "id_business_v2_customer_services" (
  "customer_id" UUID NOT NULL,
  "option_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "id_business_v2_customer_services_pkey" PRIMARY KEY ("customer_id", "option_id")
);

CREATE TABLE "id_business_v2_accounts" (
  "id" UUID NOT NULL,
  "apple_id_encrypted" TEXT NOT NULL,
  "apple_id_hash" VARCHAR(64) NOT NULL,
  "apple_id_masked" VARCHAR(255) NOT NULL,
  "password_encrypted" TEXT,
  "phone_encrypted" TEXT,
  "phone_hash" VARCHAR(64),
  "phone_masked" VARCHAR(80),
  "phone_tail" VARCHAR(8),
  "security_info_encrypted" TEXT,
  "region_option_id" UUID NOT NULL,
  "status_option_id" UUID NOT NULL,
  "supplier_option_id" UUID,
  "current_balance" DECIMAL(18, 4) NOT NULL DEFAULT 0,
  "balance_cost_amount" DECIMAL(18, 4) NOT NULL DEFAULT 0,
  "purchase_cost" DECIMAL(18, 4) NOT NULL DEFAULT 0,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "record_status" "IdBusinessV2RecordStatus" NOT NULL DEFAULT 'active',
  "remark" TEXT,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),

  CONSTRAINT "id_business_v2_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "id_business_v2_accounts_current_balance_check" CHECK ("current_balance" >= 0),
  CONSTRAINT "id_business_v2_accounts_balance_cost_amount_check" CHECK ("balance_cost_amount" >= 0),
  CONSTRAINT "id_business_v2_accounts_purchase_cost_check" CHECK ("purchase_cost" >= 0)
);

CREATE UNIQUE INDEX "id_business_v2_accounts_apple_id_hash_key"
ON "id_business_v2_accounts"("apple_id_hash");

CREATE INDEX "id_business_v2_customers_name_idx"
ON "id_business_v2_customers"("name");

CREATE INDEX "id_business_v2_customers_phone_hash_idx"
ON "id_business_v2_customers"("phone_hash");

CREATE INDEX "id_business_v2_customers_phone_tail_idx"
ON "id_business_v2_customers"("phone_tail");

CREATE INDEX "id_business_v2_customers_source_option_id_idx"
ON "id_business_v2_customers"("source_option_id");

CREATE INDEX "id_business_v2_customers_record_status_sort_order_idx"
ON "id_business_v2_customers"("record_status", "sort_order");

CREATE INDEX "id_business_v2_customers_deleted_at_idx"
ON "id_business_v2_customers"("deleted_at");

CREATE INDEX "id_business_v2_customer_tags_option_id_idx"
ON "id_business_v2_customer_tags"("option_id");

CREATE INDEX "id_business_v2_customer_services_option_id_idx"
ON "id_business_v2_customer_services"("option_id");

CREATE INDEX "id_business_v2_accounts_apple_id_masked_idx"
ON "id_business_v2_accounts"("apple_id_masked");

CREATE INDEX "id_business_v2_accounts_phone_hash_idx"
ON "id_business_v2_accounts"("phone_hash");

CREATE INDEX "id_business_v2_accounts_phone_tail_idx"
ON "id_business_v2_accounts"("phone_tail");

CREATE INDEX "id_business_v2_accounts_region_option_id_idx"
ON "id_business_v2_accounts"("region_option_id");

CREATE INDEX "id_business_v2_accounts_status_option_id_idx"
ON "id_business_v2_accounts"("status_option_id");

CREATE INDEX "id_business_v2_accounts_supplier_option_id_idx"
ON "id_business_v2_accounts"("supplier_option_id");

CREATE INDEX "id_business_v2_accounts_record_status_sort_order_idx"
ON "id_business_v2_accounts"("record_status", "sort_order");

CREATE INDEX "id_business_v2_accounts_deleted_at_idx"
ON "id_business_v2_accounts"("deleted_at");

ALTER TABLE "id_business_v2_customers"
ADD CONSTRAINT "id_business_v2_customers_source_option_id_fkey"
FOREIGN KEY ("source_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_customers"
ADD CONSTRAINT "id_business_v2_customers_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_customers"
ADD CONSTRAINT "id_business_v2_customers_updated_by_user_id_fkey"
FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_customer_tags"
ADD CONSTRAINT "id_business_v2_customer_tags_customer_id_fkey"
FOREIGN KEY ("customer_id") REFERENCES "id_business_v2_customers"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_customer_tags"
ADD CONSTRAINT "id_business_v2_customer_tags_option_id_fkey"
FOREIGN KEY ("option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_customer_services"
ADD CONSTRAINT "id_business_v2_customer_services_customer_id_fkey"
FOREIGN KEY ("customer_id") REFERENCES "id_business_v2_customers"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_customer_services"
ADD CONSTRAINT "id_business_v2_customer_services_option_id_fkey"
FOREIGN KEY ("option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_accounts"
ADD CONSTRAINT "id_business_v2_accounts_region_option_id_fkey"
FOREIGN KEY ("region_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_accounts"
ADD CONSTRAINT "id_business_v2_accounts_status_option_id_fkey"
FOREIGN KEY ("status_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_accounts"
ADD CONSTRAINT "id_business_v2_accounts_supplier_option_id_fkey"
FOREIGN KEY ("supplier_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_accounts"
ADD CONSTRAINT "id_business_v2_accounts_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_accounts"
ADD CONSTRAINT "id_business_v2_accounts_updated_by_user_id_fkey"
FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
