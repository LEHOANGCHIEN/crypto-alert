-- CreateEnum
CREATE TYPE "news_content_status" AS ENUM ('PENDING', 'OK', 'UNAVAILABLE', 'FAILED');

-- AlterTable
ALTER TABLE "news_articles" ADD COLUMN     "ai_input_hash" CHAR(64),
ADD COLUMN     "content_attempts" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "content_fetched_at" TIMESTAMPTZ(3),
ADD COLUMN     "content_html" TEXT,
ADD COLUMN     "content_status" "news_content_status" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "key_points_en" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "key_points_vi" TEXT[] DEFAULT ARRAY[]::TEXT[];
