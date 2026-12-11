-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'STAGE_CHANGE';

-- AlterTable
ALTER TABLE "Deal" ADD COLUMN     "lostAt" TIMESTAMP(3),
ADD COLUMN     "monthlyValue" DOUBLE PRECISION;


-- Backfill: deals already Lost get a lostAt so reports can date them.
UPDATE "Deal" SET "lostAt" = "updatedAt" WHERE stage = 'LOST' AND "lostAt" IS NULL;
