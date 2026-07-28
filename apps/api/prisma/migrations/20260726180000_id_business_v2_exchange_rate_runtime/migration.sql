INSERT INTO "permissions" ("id", "name", "code", "module", "action")
VALUES
  (
    '27060000-0000-4000-8000-000000000001',
    '查看 V2 汇率采集',
    'apple.exchange_rate.view',
    'apple.exchange_rate',
    'view'
  ),
  (
    '27060000-0000-4000-8000-000000000002',
    '执行 V2 汇率采集',
    'apple.exchange_rate.collect',
    'apple.exchange_rate',
    'collect'
  )
ON CONFLICT ("code") DO UPDATE
SET
  "name" = EXCLUDED."name",
  "module" = EXCLUDED."module",
  "action" = EXCLUDED."action";

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role."id", permission."id"
FROM "roles" role
JOIN "permissions" permission
  ON permission."code" = 'apple.exchange_rate.view'
WHERE role."code" IN ('finance', 'operation', 'technician')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role."id", permission."id"
FROM "roles" role
JOIN "permissions" permission
  ON permission."code" = 'apple.exchange_rate.collect'
WHERE role."code" = 'operation'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

CREATE UNIQUE INDEX "id_business_v2_exchange_rate_single_running_idx"
ON "id_business_v2_exchange_rate_runs" ("status")
WHERE "status" = 'running';
