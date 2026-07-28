CREATE OR REPLACE FUNCTION "protect_id_business_v2_balance_ledger"()
RETURNS trigger AS $$
BEGIN
  -- One-time acceptance databases may remove their own fixtures before the
  -- database is destroyed. Production and ordinary development databases
  -- cannot update or delete financial ledger evidence.
  IF TG_OP = 'DELETE' AND right(current_database(), 11) = '_acceptance' THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'V2 balance ledger is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "id_business_v2_balance_ledger_immutable"
BEFORE UPDATE OR DELETE ON "id_business_v2_balance_ledger"
FOR EACH ROW EXECUTE FUNCTION "protect_id_business_v2_balance_ledger"();
