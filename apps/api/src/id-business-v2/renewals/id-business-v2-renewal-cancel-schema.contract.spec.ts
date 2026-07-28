import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const apiRoot = resolve(process.cwd());
const schema = readFileSync(resolve(apiRoot, 'prisma/schema.prisma'), 'utf8');
const migration = readFileSync(
  resolve(
    apiRoot,
    'prisma/migrations/20260726140000_id_business_v2_renewal_cancel_requests/migration.sql'
  ),
  'utf8'
);

describe('V2605 renewal cancellation schema contract', () => {
  it('allows cancellation without inventing a target order', () => {
    expect(schema).toMatch(/targetOrderId\s+String\?/);
    expect(schema).toMatch(/requestReason\s+String\?/);
    expect(migration).toContain('ALTER COLUMN "target_order_id" DROP NOT NULL');
    expect(migration).toContain('id_business_v2_renewal_operations_target_type_check');
    expect(migration).toContain('"operation_type" = \'open\'');
    expect(migration).toContain('"target_order_id" IS NOT NULL');
    expect(migration).toContain('"operation_type" = \'cancel\'');
    expect(migration).toContain('"target_order_id" IS NULL');
  });

  it('requires a bounded cancellation reason in the database', () => {
    expect(migration).toContain('id_business_v2_renewal_operations_cancel_reason_check');
    expect(migration).toContain('char_length(btrim("request_reason")) BETWEEN 2 AND 2000');
  });
});
