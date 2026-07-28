import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function read(relativePath: string) {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

describe('V2 exchange-rate contracts', () => {
  it('keeps formula checks, immutable protection and create permission in the migration', () => {
    const migration = read(
      'prisma/migrations/20260726200000_id_business_v2_manual_exchange_rates/migration.sql'
    );

    expect(migration).toContain('id_business_v2_exchange_rate_entries_rates_check');
    expect(migration).toContain('combined_merchant_buy_average_rate_to_rmb');
    expect(migration).toContain('combined_merchant_sell_average_rate_to_rmb');
    expect(migration).toContain('mid_rate_to_rmb');
    expect(migration).toContain('id_business_v2_exchange_rate_entry_immutable');
    expect(migration).toContain('apple.exchange_rate.create');
  });

  it('keeps manual history isolated while exposing real collector endpoints', () => {
    const controller = read(
      'src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.controller.ts'
    );
    const moduleSource = read(
      'src/id-business-v2/exchange-rates/id-business-v2-exchange-rates.module.ts'
    );
    expect(controller).toContain("@Post('manual-entries')");
    expect(controller).toContain("@Get('manual-entries')");
    expect(controller).toContain("@Post('collect')");
    expect(controller).toContain("@Get('runtime')");
    expect(controller).toContain("@Patch('settings')");
    expect(moduleSource).toContain('IdBusinessV2BinanceOtcCollector');
    expect(moduleSource).toContain('IdBusinessV2OkxOtcCollector');
    expect(moduleSource).toContain('IdBusinessV2ExchangeRateWorker');
  });

  it('adds database scheduling, source auditing and permissions without deleting manual data', () => {
    const migration = read(
      'prisma/migrations/20260727090000_id_business_v2_exchange_rate_automation/migration.sql'
    );

    expect(migration).toContain('id_business_v2_exchange_rate_settings');
    expect(migration).toContain('"interval_minutes" IN (5, 15, 30, 60, 180, 360, 720, 1440)');
    expect(migration).toContain('"target_amount_rmb" DECIMAL(18, 2)');
    expect(migration).toContain('"exchange_rate_snapshot_id" UUID');
    expect(migration).toContain('"exchange_rate_prefilled_value" DECIMAL(18, 8)');
    expect(migration).toContain('"exchange_rate_was_overridden"');
    expect(migration).toContain('apple.exchange_rate.collect');
    expect(migration).toContain('apple.exchange_rate.manage');
    expect(migration).not.toContain('DROP TABLE "id_business_v2_exchange_rate_entries"');
  });
});
