ALTER TABLE "id_business_v2_options"
ADD COLUMN "country_option_id" UUID,
ADD COLUMN "business_amount" DECIMAL(18, 4),
ADD COLUMN "currency_code" VARCHAR(3);

UPDATE "id_business_v2_options" AS service
SET "country_option_id" = category."parent_id"
FROM "id_business_v2_options" AS category
WHERE service."type" = 'service'
  AND service."parent_id" = category."id"
  AND category."type" = 'business_category';

UPDATE "id_business_v2_options"
SET "currency_code" = 'USD'
WHERE "type" = 'country'
  AND "currency_code" IS NULL;

UPDATE "id_business_v2_options"
SET "business_amount" = 0
WHERE "type" = 'service'
  AND "business_amount" IS NULL;

UPDATE "id_business_v2_options"
SET
  "parent_id" = NULL,
  "unique_key" = CONCAT(
    'business_category:root:',
    LOWER(REGEXP_REPLACE(TRIM("name"), '\s+', ' ', 'g'))
  )
WHERE "type" = 'business_category';

UPDATE "id_business_v2_options"
SET "unique_key" = CONCAT(
  'service:',
  "country_option_id"::text,
  ':',
  "parent_id"::text,
  ':',
  LOWER(REGEXP_REPLACE(TRIM("name"), '\s+', ' ', 'g'))
)
WHERE "type" = 'service';

ALTER TABLE "id_business_v2_options"
ADD CONSTRAINT "id_business_v2_options_country_option_id_fkey"
FOREIGN KEY ("country_option_id")
REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

ALTER TABLE "id_business_v2_options"
ADD CONSTRAINT "id_business_v2_options_business_amount_check"
CHECK ("business_amount" IS NULL OR "business_amount" >= 0),
ADD CONSTRAINT "id_business_v2_options_currency_code_check"
CHECK ("currency_code" IS NULL OR "currency_code" ~ '^[A-Z]{3}$'),
ADD CONSTRAINT "id_business_v2_options_service_details_check"
CHECK (
  (
    "type" = 'country'
    AND "country_option_id" IS NULL
    AND "business_amount" IS NULL
    AND "currency_code" IS NOT NULL
  )
  OR
  (
    "type" = 'service'
    AND "country_option_id" IS NOT NULL
    AND "business_amount" IS NOT NULL
    AND "currency_code" IS NULL
  )
  OR
  (
    "type" NOT IN ('country', 'service')
    AND "country_option_id" IS NULL
    AND "business_amount" IS NULL
    AND "currency_code" IS NULL
  )
);

CREATE INDEX "id_business_v2_options_country_option_id_idx"
ON "id_business_v2_options"("country_option_id");
