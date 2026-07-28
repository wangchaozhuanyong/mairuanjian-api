BEGIN;

ALTER TABLE "id_business_v2_accounts"
ADD COLUMN "country_option_id" UUID;

-- Preserve already-unified rows if a database was repaired manually before this migration.
UPDATE "id_business_v2_accounts" AS account
SET "country_option_id" = current_option."id"
FROM "id_business_v2_options" AS current_option
WHERE account."region_option_id" = current_option."id"
  AND current_option."type" = 'country'
  AND current_option."deleted_at" IS NULL;

-- Prefer a unique normalized-name match when legacy regions and countries have the same name.
WITH unique_country_matches AS (
  SELECT
    region."id" AS "region_id",
    MIN(country."id"::text)::UUID AS "country_id"
  FROM "id_business_v2_options" AS region
  INNER JOIN "id_business_v2_options" AS country
    ON country."type" = 'country'
    AND country."deleted_at" IS NULL
    AND LOWER(REGEXP_REPLACE(BTRIM(country."name"), '\s+', ' ', 'g')) =
      LOWER(REGEXP_REPLACE(BTRIM(region."name"), '\s+', ' ', 'g'))
  WHERE region."type" = 'id_region'
    AND region."deleted_at" IS NULL
  GROUP BY region."id"
  HAVING COUNT(*) = 1
)
UPDATE "id_business_v2_accounts" AS account
SET "country_option_id" = match."country_id"
FROM unique_country_matches AS match
WHERE account."country_option_id" IS NULL
  AND account."region_option_id" = match."region_id";

-- The current V2 database has one referenced legacy region and one canonical country.
-- In that unambiguous case, the canonical country wins even when the two names differ.
DO $$
DECLARE
  referenced_legacy_region_count INTEGER;
  canonical_country_count INTEGER;
  canonical_country_id UUID;
BEGIN
  SELECT COUNT(DISTINCT account."region_option_id")
  INTO referenced_legacy_region_count
  FROM "id_business_v2_accounts" AS account
  INNER JOIN "id_business_v2_options" AS region
    ON region."id" = account."region_option_id"
    AND region."type" = 'id_region'
  WHERE account."country_option_id" IS NULL;

  SELECT COUNT(*), MIN(country."id"::text)::UUID
  INTO canonical_country_count, canonical_country_id
  FROM "id_business_v2_options" AS country
  WHERE country."type" = 'country'
    AND country."deleted_at" IS NULL;

  IF referenced_legacy_region_count = 1 AND canonical_country_count = 1 THEN
    UPDATE "id_business_v2_accounts"
    SET "country_option_id" = canonical_country_id
    WHERE "country_option_id" IS NULL;
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "id_business_v2_accounts"
    WHERE "country_option_id" IS NULL
  ) THEN
    RAISE EXCEPTION
      'Cannot unify ID regions: one or more accounts do not have an unambiguous country mapping';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "id_business_v2_accounts" AS account
    INNER JOIN "id_business_v2_options" AS country
      ON country."id" = account."country_option_id"
    WHERE country."type" <> 'country'
      OR country."status" <> 'active'
      OR country."deleted_at" IS NOT NULL
  ) THEN
    RAISE EXCEPTION
      'Cannot unify ID regions: an account country does not reference an active country record';
  END IF;
END
$$;

ALTER TABLE "id_business_v2_accounts"
DROP CONSTRAINT "id_business_v2_accounts_region_option_id_fkey";

DROP INDEX "id_business_v2_accounts_region_option_id_idx";

ALTER TABLE "id_business_v2_accounts"
ALTER COLUMN "country_option_id" SET NOT NULL;

ALTER TABLE "id_business_v2_accounts"
ADD CONSTRAINT "id_business_v2_accounts_country_option_id_fkey"
FOREIGN KEY ("country_option_id") REFERENCES "id_business_v2_options"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "id_business_v2_accounts_country_option_id_idx"
ON "id_business_v2_accounts"("country_option_id");

ALTER TABLE "id_business_v2_accounts"
DROP COLUMN "region_option_id";

UPDATE "id_business_v2_options"
SET
  "status" = 'disabled',
  "deleted_at" = COALESCE("deleted_at", CURRENT_TIMESTAMP),
  "updated_at" = CURRENT_TIMESTAMP
WHERE "type" = 'id_region';

COMMIT;
