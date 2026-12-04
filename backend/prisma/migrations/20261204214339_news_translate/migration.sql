-- AlterTable
ALTER TABLE "news_articles" ADD COLUMN     "content_html_vi" TEXT,
ADD COLUMN     "content_vi_at" TIMESTAMPTZ(3),
ADD COLUMN     "content_vi_hash" CHAR(64),
ADD COLUMN     "content_vi_model" VARCHAR(100);
