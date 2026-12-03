-- Hand-written: pgvector (the server image must ship it, docs/DATABASE.md §3.8)
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateEnum
CREATE TYPE "news_ai_status" AS ENUM ('PENDING', 'DONE', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "news_sentiment" AS ENUM ('POSITIVE', 'NEUTRAL', 'NEGATIVE');

-- CreateTable
CREATE TABLE "coin_description_translations" (
    "coingecko_id" VARCHAR(100) NOT NULL,
    "source_hash" CHAR(64) NOT NULL,
    "text" TEXT NOT NULL,
    "model" VARCHAR(100) NOT NULL,
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "last_error" VARCHAR(40),
    "translated_at" TIMESTAMPTZ(3),

    CONSTRAINT "coin_description_translations_pkey" PRIMARY KEY ("coingecko_id")
);

-- CreateTable
CREATE TABLE "news_articles" (
    "id" SERIAL NOT NULL,
    "source" VARCHAR(40) NOT NULL,
    "url" VARCHAR(1000) NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "title_norm_hash" CHAR(64) NOT NULL,
    "source_summary" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(3) NOT NULL,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "ai_status" "news_ai_status" NOT NULL DEFAULT 'PENDING',
    "ai_attempts" SMALLINT NOT NULL DEFAULT 0,
    "ai_content_hash" CHAR(64),
    "title_vi" VARCHAR(400),
    "summary_vi" TEXT,
    "summary_en" TEXT,
    "sentiment" "news_sentiment",
    "ai_model" VARCHAR(100),
    "ai_at" TIMESTAMPTZ(3),
    "embedding" vector(768),
    "embedding_hash" CHAR(64),

    CONSTRAINT "news_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "news_article_coins" (
    "article_id" INTEGER NOT NULL,
    "coingecko_id" VARCHAR(100) NOT NULL,

    CONSTRAINT "news_article_coins_pkey" PRIMARY KEY ("article_id","coingecko_id")
);

-- CreateTable
CREATE TABLE "ai_query_cache" (
    "query_hash" CHAR(64) NOT NULL,
    "embedding" vector(768) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_query_cache_pkey" PRIMARY KEY ("query_hash")
);

-- CreateIndex
CREATE UNIQUE INDEX "news_articles_url_key" ON "news_articles"("url");

-- CreateIndex
CREATE INDEX "news_articles_published_at_idx" ON "news_articles"("published_at" DESC);

-- CreateIndex
CREATE INDEX "news_articles_title_norm_hash_published_at_idx" ON "news_articles"("title_norm_hash", "published_at");

-- CreateIndex
CREATE INDEX "news_article_coins_coingecko_id_idx" ON "news_article_coins"("coingecko_id");

-- AddForeignKey
ALTER TABLE "coin_description_translations" ADD CONSTRAINT "coin_description_translations_coingecko_id_fkey" FOREIGN KEY ("coingecko_id") REFERENCES "coin_catalog"("coingecko_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "news_article_coins" ADD CONSTRAINT "news_article_coins_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "news_articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "news_article_coins" ADD CONSTRAINT "news_article_coins_coingecko_id_fkey" FOREIGN KEY ("coingecko_id") REFERENCES "coin_catalog"("coingecko_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: Prisma cannot declare an HNSW index. Partial, so that its drift check ignores it (docs/DATABASE.md §3.8)
CREATE INDEX "news_articles_embedding_hnsw_idx" ON "news_articles" USING hnsw ("embedding" vector_cosine_ops) WHERE "embedding" IS NOT NULL;
