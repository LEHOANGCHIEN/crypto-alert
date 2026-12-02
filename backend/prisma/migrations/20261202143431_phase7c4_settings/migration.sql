-- CreateEnum
CREATE TYPE "font_size" AS ENUM ('sm', 'md', 'lg', 'xl');

-- CreateEnum
CREATE TYPE "number_format" AS ENUM ('comma_decimal', 'dot_decimal');

-- AlterEnum
ALTER TYPE "theme" ADD VALUE 'system';

-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN     "default_interval" VARCHAR(3) NOT NULL DEFAULT '1h',
ADD COLUMN     "font_size" "font_size" NOT NULL DEFAULT 'md',
ADD COLUMN     "number_format" "number_format",
ADD COLUMN     "reduce_motion" BOOLEAN NOT NULL DEFAULT false;

-- Hand-written: Prisma does not model CHECK constraints.
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_default_interval_check" CHECK ("default_interval" IN ('1m', '15m', '1h', '4h', '1d'));
