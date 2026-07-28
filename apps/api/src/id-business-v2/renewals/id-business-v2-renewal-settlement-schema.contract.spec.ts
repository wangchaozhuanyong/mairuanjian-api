import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const apiRoot = resolve(process.cwd());
const schema = readFileSync(resolve(apiRoot, 'prisma/schema.prisma'), 'utf8');
const migration = readFileSync(
  resolve(
    apiRoot,
    'prisma/migrations/20260726160000_id_business_v2_renewal_settlement/migration.sql'
  ),
  'utf8'
);

describe('V2607 renewal settlement schema contract', () => {
  it('stores typed Apple evidence independently from mutable worker metadata', () => {
    expect(schema).toContain('model IdBusinessV2RenewalEvidence {');
    expect(schema).toContain('payloadHash');
    expect(schema).toContain('failureResolutionIdempotencyKey');
    expect(migration).toContain('CREATE TABLE "id_business_v2_renewal_evidence"');
    expect(migration).toContain('id_business_v2_renewal_evidence_page_url_check');
    expect(migration).toContain('id_business_v2_renewal_evidence_payload_hash_check');
  });

  it('rejects evidence mutation and completion without immutable evidence', () => {
    expect(migration).toContain('id_business_v2_renewal_evidence_immutable');
    expect(migration).toContain('BEFORE UPDATE OR DELETE');
    expect(migration).toContain('renewal evidence is immutable');
    expect(migration).toContain('id_business_v2_renewal_operation_validate_completion');
    expect(migration).toContain('completed renewal operation requires immutable Apple evidence');
  });

  it('models settlement and failure resolution as separate verified outcomes', () => {
    expect(migration).toContain('id_business_v2_renewal_operations_settlement_metadata_check');
    expect(migration).toContain('id_business_v2_renewal_operations_resolution_state_check');
    expect(migration).toContain("'topup_reversed'");
    expect(migration).toContain("'open_released'");
    expect(migration).toContain("'cancel_released'");
    expect(migration).toContain('id_business_v2_renewal_operations_failure_resolution_key');
  });

  it('tracks automatic renewal without cancelling the current entitlement', () => {
    expect(schema).toContain('autoRenewalStatus');
    expect(schema).toContain('autoRenewalChangedAt');
    expect(migration).toContain('id_business_v2_activations_auto_renewal_check');
    expect(migration).toContain("'enabled'");
    expect(migration).toContain("'disabled'");
  });
});
