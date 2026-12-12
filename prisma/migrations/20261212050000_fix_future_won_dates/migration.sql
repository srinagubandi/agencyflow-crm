-- A won date can't be in the future: an earlier backfill used the expected close date.
UPDATE "Deal" SET "wonAt" = LEAST("updatedAt", now()) WHERE "wonAt" > now();
