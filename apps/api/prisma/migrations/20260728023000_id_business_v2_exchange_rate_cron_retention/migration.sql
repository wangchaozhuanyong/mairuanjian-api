ALTER TABLE "id_business_v2_exchange_rate_settings"
ALTER COLUMN "interval_minutes" SET DEFAULT 30;

UPDATE "id_business_v2_exchange_rate_settings"
SET
  "auto_enabled" = true,
  "interval_minutes" = 30,
  "next_run_at" = LEAST(
    COALESCE("next_run_at", CURRENT_TIMESTAMP),
    CURRENT_TIMESTAMP
  ),
  "updated_at" = CURRENT_TIMESTAMP
WHERE "id" = 1;

CREATE OR REPLACE FUNCTION "protect_id_business_v2_exchange_rate_run"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting(
      'app.id_business_v2_exchange_rate_retention_cleanup',
      true
    ) = 'on' THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'exchange-rate runs are immutable';
  END IF;

  IF OLD."status" <> 'running' THEN
    RAISE EXCEPTION 'finished exchange-rate runs are immutable';
  END IF;

  IF NEW."status" = 'running'
    OR NEW."id" <> OLD."id"
    OR NEW."trigger_type" <> OLD."trigger_type"
    OR NEW."asset" <> OLD."asset"
    OR NEW."fiat" <> OLD."fiat"
    OR NEW."started_at" <> OLD."started_at"
    OR NEW."triggered_by_user_id" IS DISTINCT FROM OLD."triggered_by_user_id"
    OR NEW."created_at" <> OLD."created_at" THEN
    RAISE EXCEPTION 'exchange-rate run identity cannot be changed';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION "protect_id_business_v2_exchange_rate_evidence"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting(
      'app.id_business_v2_exchange_rate_retention_cleanup',
      true
    ) = 'on' THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'exchange-rate snapshot evidence is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION "cleanup_id_business_v2_exchange_rate_history"()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  cutoff_at TIMESTAMPTZ := clock_timestamp() - INTERVAL '1 month';
  eligible_run_ids UUID[];
  deleted_run_count INTEGER := 0;
  deleted_snapshot_count INTEGER := 0;
  deleted_provider_snapshot_count INTEGER := 0;
  deleted_quote_sample_count INTEGER := 0;
  preserved_referenced_run_count INTEGER := 0;
BEGIN
  SELECT COALESCE(array_agg(run."id"), ARRAY[]::UUID[])
  INTO eligible_run_ids
  FROM "id_business_v2_exchange_rate_runs" run
  WHERE run."status" <> 'running'
    AND run."started_at" < cutoff_at
    AND NOT EXISTS (
      SELECT 1
      FROM "id_business_v2_exchange_rate_snapshots" snapshot
      JOIN "id_business_v2_gift_cards" gift_card
        ON gift_card."exchange_rate_snapshot_id" = snapshot."id"
      WHERE snapshot."run_id" = run."id"
    );

  SELECT COUNT(*)::INTEGER
  INTO preserved_referenced_run_count
  FROM "id_business_v2_exchange_rate_runs" run
  WHERE run."status" <> 'running'
    AND run."started_at" < cutoff_at
    AND EXISTS (
      SELECT 1
      FROM "id_business_v2_exchange_rate_snapshots" snapshot
      JOIN "id_business_v2_gift_cards" gift_card
        ON gift_card."exchange_rate_snapshot_id" = snapshot."id"
      WHERE snapshot."run_id" = run."id"
    );

  PERFORM set_config(
    'app.id_business_v2_exchange_rate_retention_cleanup',
    'on',
    true
  );

  IF cardinality(eligible_run_ids) > 0 THEN
    DELETE FROM "id_business_v2_exchange_rate_quote_samples" sample
    USING "id_business_v2_exchange_rate_provider_snapshots" provider_snapshot,
      "id_business_v2_exchange_rate_snapshots" snapshot
    WHERE sample."provider_snapshot_id" = provider_snapshot."id"
      AND provider_snapshot."snapshot_id" = snapshot."id"
      AND snapshot."run_id" = ANY(eligible_run_ids);
    GET DIAGNOSTICS deleted_quote_sample_count = ROW_COUNT;

    DELETE FROM "id_business_v2_exchange_rate_provider_snapshots" provider_snapshot
    USING "id_business_v2_exchange_rate_snapshots" snapshot
    WHERE provider_snapshot."snapshot_id" = snapshot."id"
      AND snapshot."run_id" = ANY(eligible_run_ids);
    GET DIAGNOSTICS deleted_provider_snapshot_count = ROW_COUNT;

    DELETE FROM "id_business_v2_exchange_rate_snapshots"
    WHERE "run_id" = ANY(eligible_run_ids);
    GET DIAGNOSTICS deleted_snapshot_count = ROW_COUNT;

    DELETE FROM "id_business_v2_exchange_rate_runs"
    WHERE "id" = ANY(eligible_run_ids);
    GET DIAGNOSTICS deleted_run_count = ROW_COUNT;
  END IF;

  PERFORM set_config(
    'app.id_business_v2_exchange_rate_retention_cleanup',
    'off',
    true
  );

  RETURN jsonb_build_object(
    'cutoff',
    cutoff_at,
    'deletedRuns',
    deleted_run_count,
    'deletedSnapshots',
    deleted_snapshot_count,
    'deletedProviderSnapshots',
    deleted_provider_snapshot_count,
    'deletedQuoteSamples',
    deleted_quote_sample_count,
    'preservedReferencedRuns',
    preserved_referenced_run_count
  );
END;
$$;

REVOKE ALL ON FUNCTION "cleanup_id_business_v2_exchange_rate_history"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "cleanup_id_business_v2_exchange_rate_history"() TO postgres;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_available_extensions
    WHERE "name" = 'pg_net'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_extension
    WHERE "extname" = 'pg_net'
  ) THEN
    EXECUTE 'CREATE EXTENSION pg_net';
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR feature_not_supported THEN
    RAISE NOTICE 'pg_net is unavailable; enable it in the Supabase Dashboard';
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_available_extensions
    WHERE "name" = 'pg_cron'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_extension
    WHERE "extname" = 'pg_cron'
  ) THEN
    EXECUTE 'CREATE EXTENSION pg_cron';
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR feature_not_supported THEN
    RAISE NOTICE 'pg_cron is unavailable; enable it in the Supabase Dashboard';
END;
$$;

CREATE OR REPLACE FUNCTION "invoke_id_business_v2_exchange_rate_cron"()
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  endpoint_url TEXT;
  cron_secret TEXT;
  request_id BIGINT;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NULL
    OR to_regnamespace('net') IS NULL THEN
    RETURN NULL;
  END IF;

  EXECUTE $secret_query$
    SELECT "decrypted_secret"
    FROM vault.decrypted_secrets
    WHERE "name" = $1
    ORDER BY "updated_at" DESC
    LIMIT 1
  $secret_query$
  INTO endpoint_url
  USING 'id_business_v2_exchange_rate_cron_url';

  EXECUTE $secret_query$
    SELECT "decrypted_secret"
    FROM vault.decrypted_secrets
    WHERE "name" = $1
    ORDER BY "updated_at" DESC
    LIMIT 1
  $secret_query$
  INTO cron_secret
  USING 'id_business_v2_exchange_rate_cron_secret';

  IF endpoint_url IS NULL OR cron_secret IS NULL THEN
    RETURN NULL;
  END IF;
  IF endpoint_url !~ '^https://'
    OR endpoint_url !~ '/functions/v1/v2-api/api/id-business-v2/exchange-rates/cron$' THEN
    RAISE EXCEPTION 'V2 exchange-rate Cron URL is invalid';
  END IF;
  IF char_length(cron_secret) < 32 THEN
    RAISE EXCEPTION 'V2 exchange-rate Cron secret is too short';
  END IF;

  EXECUTE $http_request$
    SELECT net.http_post(
      url := $1,
      headers := jsonb_build_object(
        'Content-Type',
        'application/json',
        'Authorization',
        'Bearer ' || $2
      ),
      body := jsonb_build_object('scheduledAt', clock_timestamp()),
      timeout_milliseconds := 30000
    )
  $http_request$
  INTO request_id
  USING endpoint_url, cron_secret;

  RETURN request_id;
END;
$$;

REVOKE ALL ON FUNCTION "invoke_id_business_v2_exchange_rate_cron"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "invoke_id_business_v2_exchange_rate_cron"() TO postgres;

DO $$
DECLARE
  existing_job_id BIGINT;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RAISE NOTICE 'pg_cron is unavailable; V2 exchange-rate Cron job was not installed';
    RETURN;
  END IF;

  FOR existing_job_id IN
    EXECUTE
      'SELECT "jobid" FROM cron.job WHERE "jobname" = $1'
    USING 'id-business-v2-exchange-rate-every-30-minutes'
  LOOP
    EXECUTE 'SELECT cron.unschedule($1)' USING existing_job_id;
  END LOOP;

  EXECUTE $schedule$
    SELECT cron.schedule(
      'id-business-v2-exchange-rate-every-30-minutes',
      '*/30 * * * *',
      'SELECT public.invoke_id_business_v2_exchange_rate_cron();'
    )
  $schedule$;
END;
$$;
