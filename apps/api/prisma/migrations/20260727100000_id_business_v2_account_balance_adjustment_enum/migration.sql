ALTER TYPE "IdBusinessV2BalanceLedgerEntryType"
ADD VALUE IF NOT EXISTS 'opening_balance';

ALTER TYPE "IdBusinessV2BalanceLedgerEntryType"
ADD VALUE IF NOT EXISTS 'manual_adjustment';

ALTER TYPE "IdBusinessV2BalanceDirection"
ADD VALUE IF NOT EXISTS 'adjustment';
