-- New partners default to monthly commissions on client payments. Existing partners keep their setting.
-- AlterTable
ALTER TABLE "Partner" ALTER COLUMN "commissionTrigger" SET DEFAULT 'RECURRING';

