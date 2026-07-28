import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const apiRoot = resolve(process.cwd());
const schema = readFileSync(resolve(apiRoot, 'prisma/schema.prisma'), 'utf8');
const ledgerTypeMigration = readFileSync(
  resolve(
    apiRoot,
    'prisma/migrations/20260726105000_id_business_v2_order_ledger_types/migration.sql'
  ),
  'utf8'
);
const migration = readFileSync(
  resolve(
    apiRoot,
    'prisma/migrations/20260726110000_id_business_v2_orders_locks_activations/migration.sql'
  ),
  'utf8'
);

function prismaModel(name: string) {
  const match = schema.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`));
  expect(match, `Prisma model ${name} should exist`).not.toBeNull();
  return match?.[1] ?? '';
}

describe('V2501 order schema contract', () => {
  it('commits new balance ledger enum values before the order schema migration uses them', () => {
    expect(ledgerTypeMigration).toContain('ALTER TYPE "IdBusinessV2BalanceLedgerEntryType"');
    expect(ledgerTypeMigration).toContain("ADD VALUE 'order_consumption'");
    expect(ledgerTypeMigration).toContain("ADD VALUE 'order_consumption_reversal'");
    expect(migration.trimStart()).toMatch(/^CREATE TYPE "IdBusinessV2OrderStatus"/);
  });

  it('keeps orders, locks, and activations inside the isolated V2 namespace', () => {
    expect(schema).toContain('model IdBusinessV2Order {');
    expect(schema).toContain('model IdBusinessV2AccountLock {');
    expect(schema).toContain('model IdBusinessV2Activation {');
    expect(migration).toContain('CREATE TABLE "id_business_v2_orders"');
    expect(migration).toContain('CREATE TABLE "id_business_v2_account_locks"');
    expect(migration).toContain('CREATE TABLE "id_business_v2_activations"');
    expect(migration).not.toMatch(
      /REFERENCES "(?:apple_orders|apple_account_locks|service_activations)"/
    );
  });

  it('stores financial inputs as Decimal and keeps profit server-owned', () => {
    const order = prismaModel('IdBusinessV2Order');

    for (const field of [
      'receivedAmount',
      'platformFeeAmount',
      'accountCostAmount',
      'balanceAmount',
      'balanceCostAmount'
    ]) {
      expect(order).toMatch(new RegExp(`${field}\\s+Decimal\\s+`));
    }
    expect(order).toMatch(/refundCostAmount\s+Decimal\?/);
    expect(order).toMatch(/profitAmount\s+Decimal\?/);
    expect(migration).toContain('"status" <> \'refunded\' OR "refund_cost_amount" IS NOT NULL');
    expect(migration).toContain('"profit_amount" IS NOT NULL');
  });

  it('encrypts the customer website account and requires idempotent order identity', () => {
    const order = prismaModel('IdBusinessV2Order');

    expect(order).toContain('websiteAccountEncrypted');
    expect(order).toContain('websiteAccountHash');
    expect(order).toContain('websiteAccountMasked');
    expect(order).not.toMatch(/\bwebsiteAccount\s+/);
    expect(order).toMatch(/orderNo\s+String\s+@unique/);
    expect(order).toMatch(/idempotencyKey\s+String\s+@unique/);
    expect(order).toContain(
      '@@unique([settlementPlatformOptionId, platformOrderNo], map: "id_business_v2_orders_platform_order_key")'
    );
  });

  it('enforces active-lock uniqueness and lifecycle evidence in PostgreSQL', () => {
    expect(migration).toContain('id_business_v2_account_locks_active_global_key');
    expect(migration).toContain('id_business_v2_account_locks_active_service_key');
    expect(migration).toContain('id_business_v2_account_locks_active_order_key');
    expect(migration.match(/WHERE "status" = 'active'/g)).toHaveLength(3);
    expect(migration).toContain('id_business_v2_account_locks_scope_check');
    expect(migration).toContain('id_business_v2_account_locks_expiry_check');
    expect(migration).toContain('id_business_v2_account_locks_lifecycle_check');
  });

  it('links order consumption to the immutable balance ledger and one activation', () => {
    const ledger = prismaModel('IdBusinessV2BalanceLedger');
    const activation = prismaModel('IdBusinessV2Activation');

    expect(schema).toContain('order_consumption');
    expect(schema).toContain('order_consumption_reversal');
    expect(ledger).toContain('orderId');
    expect(ledger).toContain('@@unique([orderId, entryType])');
    expect(ledger).not.toMatch(/\bupdatedAt\b|\bdeletedAt\b/);
    expect(migration).toContain('"entry_type" = \'order_consumption\'');
    expect(migration).toContain('"direction" = \'debit\'');
    expect(migration).toContain('"entry_type" = \'order_consumption_reversal\'');
    expect(migration).toContain('"direction" = \'credit\'');
    expect(activation).toMatch(/orderId\s+String\s+@unique/);
    expect(migration).toContain('id_business_v2_activations_due_at_check');
  });
});
