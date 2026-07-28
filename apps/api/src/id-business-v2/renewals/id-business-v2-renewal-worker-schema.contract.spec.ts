import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const apiRoot = resolve(process.cwd());
const schema = readFileSync(resolve(apiRoot, 'prisma/schema.prisma'), 'utf8');
const enumMigration = readFileSync(
  resolve(
    apiRoot,
    'prisma/migrations/20260726145000_id_business_v2_renewal_topup_type/migration.sql'
  ),
  'utf8'
);
const migration = readFileSync(
  resolve(apiRoot, 'prisma/migrations/20260726150000_id_business_v2_renewal_worker/migration.sql'),
  'utf8'
);
const actionWorker = readFileSync(
  resolve(apiRoot, '../../scripts/apple-action-worker.mjs'),
  'utf8'
);

describe('V2606 renewal Apple worker schema contract', () => {
  it('models topup, open, and cancel as isolated V2 renewal operations', () => {
    expect(schema).toContain('topup');
    expect(schema).toContain('giftCardId');
    expect(schema).toContain('workerAttemptCount');
    expect(schema).toContain('workerResultPayload');
    expect(enumMigration).toContain("ADD VALUE 'topup'");
    expect(migration).toContain('id_business_v2_renewal_operations_gift_card_id_fkey');
    expect(migration).not.toMatch(
      /REFERENCES "(?:automation_tasks|renewal_tasks|service_activations|apple_orders)"/
    );
  });

  it('keeps repeated topups possible while open and cancel remain source-unique', () => {
    expect(migration).toContain('DROP INDEX "id_business_v2_renewal_operations_source_type_key"');
    expect(migration).toContain("WHERE \"operation_type\" IN ('open', 'cancel')");
    expect(migration).toContain('id_business_v2_renewal_operations_gift_card_id_key');
  });

  it('requires real worker evidence before an external success state', () => {
    expect(migration).toContain('id_business_v2_renewal_operations_execution_state_check');
    expect(migration).toContain('"apple_official_executed" = true');
    expect(migration).toContain('"apple_official_executed" = false');
    expect(migration).toContain('id_business_v2_renewal_operations_success_payload_check');
    expect(migration).toContain('jsonb_typeof("worker_result_payload") = \'object\'');
    expect(migration).toContain("\"worker_result_payload\" ->> 'workerStatus' = 'success'");
    expect(migration).toContain('"worker_result_payload" -> \'applePageEvidence\'');
    expect(migration).toContain("'^https://([a-z0-9-]+\\.)*apple\\.com(/|$)'");
    expect(migration).toContain(
      "\"worker_result_payload\" -> 'applePageEvidence' ->> 'resultState' = 'completed'"
    );
  });

  it('supports a guarded open-subscription recipe without default fake success', () => {
    expect(actionWorker).toContain("'open_subscription'");
    expect(actionWorker).toContain('APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON');
    expect(actionWorker).toContain('confirmOpenSubscriptionAutomation');
    expect(actionWorker).toContain(
      '该内置 Worker 未配置动作配方，默认不执行 Apple 破坏性或改资料动作'
    );
  });
});
