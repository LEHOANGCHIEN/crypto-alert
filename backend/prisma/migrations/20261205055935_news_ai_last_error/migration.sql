-- news-ai-fixes §2: why the last attempt of an article failed (code + validation path), cleared on success.
ALTER TABLE "news_articles" ADD COLUMN     "ai_last_error" VARCHAR(60);

-- One-time recovery (news-ai-fixes §2): recent articles that failed because of the old length rule get three new attempts.
UPDATE "news_articles" SET "ai_status" = 'PENDING', "ai_attempts" = 0, "ai_last_error" = NULL
WHERE "ai_status" = 'FAILED' AND "published_at" > now() - interval '14 days';
