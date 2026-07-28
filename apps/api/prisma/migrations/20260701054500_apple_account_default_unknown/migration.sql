-- Do not let direct database inserts or raw Prisma creates place unverified
-- Apple IDs into the normal pool by omission.
ALTER TABLE "apple_accounts" ALTER COLUMN "status" SET DEFAULT 'unknown';
