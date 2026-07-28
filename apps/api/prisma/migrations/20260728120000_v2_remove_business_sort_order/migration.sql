DROP INDEX "id_business_v2_customers_record_status_sort_order_idx";
DROP INDEX "id_business_v2_accounts_record_status_sort_order_idx";
DROP INDEX "id_business_v2_orders_sort_order_idx";
DROP INDEX "id_business_v2_activations_sort_order_idx";

ALTER TABLE "id_business_v2_customers"
DROP COLUMN "sort_order";

ALTER TABLE "id_business_v2_accounts"
DROP COLUMN "sort_order";

ALTER TABLE "id_business_v2_orders"
DROP COLUMN "sort_order";

ALTER TABLE "id_business_v2_activations"
DROP COLUMN "sort_order";

CREATE INDEX "id_business_v2_customers_record_status_updated_at_idx"
ON "id_business_v2_customers"("record_status", "updated_at");

CREATE INDEX "id_business_v2_accounts_record_status_updated_at_idx"
ON "id_business_v2_accounts"("record_status", "updated_at");
