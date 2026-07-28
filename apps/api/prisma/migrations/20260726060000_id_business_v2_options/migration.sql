CREATE TYPE "IdBusinessV2OptionType" AS ENUM (
  'id_status',
  'id_region',
  'customer_source',
  'customer_tag',
  'country',
  'business_category',
  'service',
  'id_supplier',
  'topup_supplier',
  'settlement_platform'
);

CREATE TYPE "IdBusinessV2OptionStatus" AS ENUM ('active', 'disabled');

CREATE TABLE "id_business_v2_options" (
  "id" UUID NOT NULL,
  "type" "IdBusinessV2OptionType" NOT NULL,
  "code" VARCHAR(120) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "unique_key" VARCHAR(360) NOT NULL,
  "parent_id" UUID,
  "fixed_fee" DECIMAL(18, 4) NOT NULL DEFAULT 0,
  "percentage_fee" DECIMAL(9, 4) NOT NULL DEFAULT 0,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "status" "IdBusinessV2OptionStatus" NOT NULL DEFAULT 'active',
  "is_system" BOOLEAN NOT NULL DEFAULT false,
  "remark" TEXT,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  "deleted_at" TIMESTAMPTZ(6),

  CONSTRAINT "id_business_v2_options_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "id_business_v2_options_unique_key_key"
ON "id_business_v2_options"("unique_key");

CREATE UNIQUE INDEX "id_business_v2_options_type_code_key"
ON "id_business_v2_options"("type", "code");

CREATE INDEX "id_business_v2_options_type_status_sort_order_idx"
ON "id_business_v2_options"("type", "status", "sort_order");

CREATE INDEX "id_business_v2_options_parent_id_idx"
ON "id_business_v2_options"("parent_id");

CREATE INDEX "id_business_v2_options_deleted_at_idx"
ON "id_business_v2_options"("deleted_at");

ALTER TABLE "id_business_v2_options"
ADD CONSTRAINT "id_business_v2_options_parent_id_fkey"
FOREIGN KEY ("parent_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_options"
ADD CONSTRAINT "id_business_v2_options_created_by_user_id_fkey"
FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_options"
ADD CONSTRAINT "id_business_v2_options_updated_by_user_id_fkey"
FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "id_business_v2_options" (
  "id",
  "type",
  "code",
  "name",
  "unique_key",
  "sort_order",
  "status",
  "is_system",
  "created_at",
  "updated_at"
)
VALUES
  (
    '10000000-0000-4000-8000-000000000001',
    'id_status',
    'normal',
    '正常',
    'id_status:root:正常',
    10,
    'active',
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    'id_status',
    'frozen',
    '冻结',
    'id_status:root:冻结',
    20,
    'active',
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
  );
