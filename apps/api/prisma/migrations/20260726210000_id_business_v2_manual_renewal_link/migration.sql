ALTER TABLE "id_business_v2_activations"
ADD COLUMN "renewed_from_activation_id" UUID;

CREATE UNIQUE INDEX "id_business_v2_activations_renewed_from_activation_id_key"
ON "id_business_v2_activations"("renewed_from_activation_id");

ALTER TABLE "id_business_v2_activations"
ADD CONSTRAINT "id_business_v2_activations_renewed_from_activation_id_fkey"
FOREIGN KEY ("renewed_from_activation_id")
REFERENCES "id_business_v2_activations"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;
