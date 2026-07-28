CREATE TABLE IF NOT EXISTS "v2_auth_identities" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "auth_user_id" UUID NOT NULL,
  "legacy_user_id" UUID NOT NULL,
  "username_normalized" VARCHAR(100) NOT NULL,
  "auth_email" VARCHAR(255) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "must_reset_password" BOOLEAN NOT NULL DEFAULT true,
  "last_authenticated_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "v2_auth_identities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "v2_auth_identities_auth_user_id_key"
  ON "v2_auth_identities"("auth_user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "v2_auth_identities_legacy_user_id_key"
  ON "v2_auth_identities"("legacy_user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "v2_auth_identities_username_normalized_key"
  ON "v2_auth_identities"("username_normalized");
CREATE UNIQUE INDEX IF NOT EXISTS "v2_auth_identities_auth_email_key"
  ON "v2_auth_identities"("auth_email");
CREATE INDEX IF NOT EXISTS "v2_auth_identities_enabled_idx"
  ON "v2_auth_identities"("enabled");
CREATE INDEX IF NOT EXISTS "v2_auth_identities_created_at_idx"
  ON "v2_auth_identities"("created_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'v2_auth_identities_legacy_user_id_fkey'
  ) THEN
    ALTER TABLE "v2_auth_identities"
      ADD CONSTRAINT "v2_auth_identities_legacy_user_id_fkey"
      FOREIGN KEY ("legacy_user_id")
      REFERENCES "users"("id")
      ON DELETE CASCADE
      ON UPDATE CASCADE;
  END IF;
END
$$;

ALTER TABLE "v2_auth_identities" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "v2_auth_identities" FROM anon, authenticated;
GRANT ALL ON TABLE "v2_auth_identities" TO service_role;

DO $$
DECLARE
  target_table text;
BEGIN
  FOR target_table IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND (
        tablename LIKE 'id_business_v2_%'
        OR tablename IN (
          'users',
          'roles',
          'permissions',
          'user_roles',
          'role_permissions',
          'audit_logs',
          'customers',
          'source_platforms',
          'attachments'
        )
      )
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target_table);
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM anon, authenticated',
      target_table
    );
  END LOOP;
END
$$;
