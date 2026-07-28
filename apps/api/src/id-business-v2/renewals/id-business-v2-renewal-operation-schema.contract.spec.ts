import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const apiRoot = resolve(process.cwd());
const schema = readFileSync(resolve(apiRoot, 'prisma/schema.prisma'), 'utf8');
const migration = readFileSync(
  resolve(
    apiRoot,
    'prisma/migrations/20260726130000_id_business_v2_renewal_operations/migration.sql'
  ),
  'utf8'
);

describe('V2604 renewal operation schema contract', () => {
  it('uses an explicit waiting-external order status and isolated V2 operation table', () => {
    expect(schema).toContain('waiting_external');
    expect(schema).toContain('model IdBusinessV2RenewalOperation {');
    expect(migration).toContain("ADD VALUE 'waiting_external'");
    expect(migration).toContain('CREATE TABLE "id_business_v2_renewal_operations"');
    expect(migration).not.toMatch(
      /REFERENCES "(?:renewal_tasks|service_activations|apple_orders)"/
    );
  });

  it('enforces source, target order, idempotency, and active account uniqueness', () => {
    expect(migration).toContain('id_business_v2_renewal_operations_source_type_key');
    expect(migration).toContain('id_business_v2_renewal_operations_target_order_id_key');
    expect(migration).toContain('id_business_v2_renewal_operations_idempotency_key_key');
    expect(migration).toContain('id_business_v2_renewal_operations_active_account_key');
    expect(migration).toContain("'external_succeeded_pending_settlement'");
  });

  it('does not allow waiting or completed states to invent Apple evidence', () => {
    expect(migration).toContain('id_business_v2_renewal_operations_waiting_evidence_check');
    expect(migration).toContain('id_business_v2_renewal_operations_completion_evidence_check');
    expect(migration).toContain('"apple_official_executed" = false');
    expect(migration).toContain('"apple_official_executed" = true');
  });
});
