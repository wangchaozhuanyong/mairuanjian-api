ALTER TABLE "id_business_v2_renewal_operations"
ADD COLUMN "request_reason" TEXT;

ALTER TABLE "id_business_v2_renewal_operations"
ALTER COLUMN "target_order_id" DROP NOT NULL;

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_target_type_check"
CHECK (
  (
    "operation_type" = 'open'
    AND "target_order_id" IS NOT NULL
  )
  OR (
    "operation_type" = 'cancel'
    AND "target_order_id" IS NULL
  )
);

ALTER TABLE "id_business_v2_renewal_operations"
ADD CONSTRAINT "id_business_v2_renewal_operations_cancel_reason_check"
CHECK (
  "operation_type" <> 'cancel'
  OR (
    "request_reason" IS NOT NULL
    AND char_length(btrim("request_reason")) BETWEEN 2 AND 2000
  )
);
