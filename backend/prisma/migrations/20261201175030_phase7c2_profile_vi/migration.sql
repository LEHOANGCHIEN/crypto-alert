-- AlterTable
ALTER TABLE "coin_profiles" ADD COLUMN     "description_vi" TEXT;

-- Refetch every existing profile through the normal job (<= 25 calls per UTC day, budget guard unchanged) so description_vi gets filled.
UPDATE "coin_profiles" SET "updated_at" = '1970-01-01';
