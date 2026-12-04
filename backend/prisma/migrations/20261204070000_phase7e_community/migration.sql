-- CreateEnum
CREATE TYPE "post_status" AS ENUM ('PUBLISHED', 'HIDDEN', 'REMOVED', 'DELETED');

-- CreateEnum
CREATE TYPE "hidden_by" AS ENUM ('AI', 'REPORTS', 'ADMIN');

-- CreateEnum
CREATE TYPE "mod_status" AS ENUM ('PENDING', 'ALLOW', 'REVIEW', 'BLOCK', 'SKIPPED');

-- CreateEnum
CREATE TYPE "idea_direction" AS ENUM ('LONG', 'SHORT', 'NEUTRAL');

-- CreateEnum
CREATE TYPE "vote_side" AS ENUM ('BULL', 'BEAR');

-- CreateEnum
CREATE TYPE "report_reason" AS ENUM ('SPAM', 'SCAM', 'ABUSE', 'SEXUAL', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "notification_type" ADD VALUE 'COMMUNITY_COMMENT';
ALTER TYPE "notification_type" ADD VALUE 'COMMUNITY_REPLY';
ALTER TYPE "notification_type" ADD VALUE 'COMMUNITY_LIKE';
ALTER TYPE "notification_type" ADD VALUE 'COMMUNITY_FOLLOW';
ALTER TYPE "notification_type" ADD VALUE 'COMMUNITY_NEW_IDEA';
ALTER TYPE "notification_type" ADD VALUE 'COMMUNITY_MODERATION';

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "dedupe_key" VARCHAR(120);

-- AlterTable (hand-written from here to the CHECK: add as NULL, backfill every existing user, then the constraints)
ALTER TABLE "users" ADD COLUMN     "bio" VARCHAR(160),
ADD COLUMN     "username" VARCHAR(20);

-- The same steps as backend/src/modules/users/username.ts: from the display name, never from the email. Needs a UTF8 database.
-- backfill:start
DO $$
DECLARE
  u RECORD;
  base TEXT;
  candidate TEXT;
  suffix TEXT;
  n INT;
  reserved TEXT[] := ARRAY['admin', 'administrator', 'moderator', 'mod', 'me', 'api', 'new', 'settings', 'support', 'system', 'crypto', 'cryptoalert', 'root', 'null', 'undefined'];
BEGIN
  FOR u IN SELECT id, display_name FROM users ORDER BY id LOOP
    base := regexp_replace(normalize(lower(u.display_name), NFD), E'[\u0300-\u036f]', '', 'g');
    base := regexp_replace(lower(translate(base, 'đĐ', 'dd')), '[^a-z0-9]+', '_', 'g');
    base := rtrim(left(btrim(base, '_'), 16), '_');
    IF length(base) < 3 THEN
      base := 'user';
    END IF;
    candidate := base;
    n := 0;
    WHILE candidate = ANY (reserved) OR EXISTS (SELECT 1 FROM users WHERE username = candidate) LOOP
      suffix := '_' || u.id || CASE WHEN n = 0 THEN '' ELSE '_' || n END;
      candidate := rtrim(left(base, 20 - length(suffix)), '_') || suffix;
      n := n + 1;
    END LOOP;
    UPDATE users SET username = candidate WHERE id = u.id;
  END LOOP;
END $$;
-- backfill:end

ALTER TABLE "users" ALTER COLUMN "username" SET NOT NULL;
ALTER TABLE "users" ADD CONSTRAINT "users_username_format" CHECK ("username" ~ '^[a-z0-9_]{3,20}$');

-- CreateTable
CREATE TABLE "ideas" (
    "id" SERIAL NOT NULL,
    "author_id" INTEGER NOT NULL,
    "symbol" VARCHAR(20) NOT NULL,
    "interval" VARCHAR(3) NOT NULL,
    "direction" "idea_direction" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "body" TEXT NOT NULL,
    "chart_state" JSONB NOT NULL,
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "comment_count" INTEGER NOT NULL DEFAULT 0,
    "status" "post_status" NOT NULL DEFAULT 'PUBLISHED',
    "hidden_by" "hidden_by",
    "content_hash" CHAR(64) NOT NULL,
    "mod_status" "mod_status" NOT NULL DEFAULT 'PENDING',
    "mod_input_hash" CHAR(64),
    "mod_categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "mod_attempts" SMALLINT NOT NULL DEFAULT 0,
    "mod_at" TIMESTAMPTZ(3),
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "edited_at" TIMESTAMPTZ(3),

    CONSTRAINT "ideas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idea_images" (
    "idea_id" INTEGER NOT NULL,
    "mime" VARCHAR(20) NOT NULL,
    "width" SMALLINT NOT NULL,
    "height" SMALLINT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "sha256" CHAR(64) NOT NULL,

    CONSTRAINT "idea_images_pkey" PRIMARY KEY ("idea_id")
);

-- CreateTable
CREATE TABLE "minds" (
    "id" SERIAL NOT NULL,
    "author_id" INTEGER NOT NULL,
    "symbol" VARCHAR(20) NOT NULL,
    "body" TEXT NOT NULL,
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "comment_count" INTEGER NOT NULL DEFAULT 0,
    "status" "post_status" NOT NULL DEFAULT 'PUBLISHED',
    "hidden_by" "hidden_by",
    "content_hash" CHAR(64) NOT NULL,
    "mod_status" "mod_status" NOT NULL DEFAULT 'PENDING',
    "mod_input_hash" CHAR(64),
    "mod_categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "mod_attempts" SMALLINT NOT NULL DEFAULT 0,
    "mod_at" TIMESTAMPTZ(3),
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "edited_at" TIMESTAMPTZ(3),

    CONSTRAINT "minds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comments" (
    "id" SERIAL NOT NULL,
    "author_id" INTEGER NOT NULL,
    "idea_id" INTEGER,
    "mind_id" INTEGER,
    "parent_id" INTEGER,
    "body" TEXT NOT NULL,
    "status" "post_status" NOT NULL DEFAULT 'PUBLISHED',
    "hidden_by" "hidden_by",
    "content_hash" CHAR(64) NOT NULL,
    "mod_status" "mod_status" NOT NULL DEFAULT 'PENDING',
    "mod_input_hash" CHAR(64),
    "mod_categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "mod_attempts" SMALLINT NOT NULL DEFAULT 0,
    "mod_at" TIMESTAMPTZ(3),
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "edited_at" TIMESTAMPTZ(3),

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "likes" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "idea_id" INTEGER,
    "mind_id" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "likes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "follows" (
    "follower_id" INTEGER NOT NULL,
    "followee_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "follows_pkey" PRIMARY KEY ("follower_id","followee_id")
);

-- CreateTable
CREATE TABLE "community_votes" (
    "user_id" INTEGER NOT NULL,
    "symbol" VARCHAR(20) NOT NULL,
    "day" DATE NOT NULL,
    "side" "vote_side" NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "community_votes_pkey" PRIMARY KEY ("user_id","symbol","day")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" SERIAL NOT NULL,
    "reporter_id" INTEGER NOT NULL,
    "idea_id" INTEGER,
    "mind_id" INTEGER,
    "comment_id" INTEGER,
    "reason" "report_reason" NOT NULL,
    "note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ideas_status_created_at_idx" ON "ideas"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ideas_symbol_created_at_idx" ON "ideas"("symbol", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ideas_author_id_created_at_idx" ON "ideas"("author_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "minds_status_created_at_idx" ON "minds"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "minds_symbol_created_at_idx" ON "minds"("symbol", "created_at" DESC);

-- CreateIndex
CREATE INDEX "minds_author_id_created_at_idx" ON "minds"("author_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "comments_idea_id_created_at_idx" ON "comments"("idea_id", "created_at");

-- CreateIndex
CREATE INDEX "comments_mind_id_created_at_idx" ON "comments"("mind_id", "created_at");

-- CreateIndex
CREATE INDEX "comments_parent_id_idx" ON "comments"("parent_id");

-- CreateIndex
CREATE INDEX "likes_idea_id_created_at_idx" ON "likes"("idea_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "likes_user_id_idea_id_key" ON "likes"("user_id", "idea_id");

-- CreateIndex
CREATE UNIQUE INDEX "likes_user_id_mind_id_key" ON "likes"("user_id", "mind_id");

-- CreateIndex
CREATE INDEX "follows_followee_id_idx" ON "follows"("followee_id");

-- CreateIndex
CREATE INDEX "community_votes_symbol_day_idx" ON "community_votes"("symbol", "day");

-- CreateIndex
CREATE UNIQUE INDEX "reports_reporter_id_idea_id_key" ON "reports"("reporter_id", "idea_id");

-- CreateIndex
CREATE UNIQUE INDEX "reports_reporter_id_mind_id_key" ON "reports"("reporter_id", "mind_id");

-- CreateIndex
CREATE UNIQUE INDEX "reports_reporter_id_comment_id_key" ON "reports"("reporter_id", "comment_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_dedupe_key_key" ON "notifications"("user_id", "dedupe_key");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- AddForeignKey
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idea_images" ADD CONSTRAINT "idea_images_idea_id_fkey" FOREIGN KEY ("idea_id") REFERENCES "ideas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "minds" ADD CONSTRAINT "minds_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_idea_id_fkey" FOREIGN KEY ("idea_id") REFERENCES "ideas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_mind_id_fkey" FOREIGN KEY ("mind_id") REFERENCES "minds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "likes" ADD CONSTRAINT "likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "likes" ADD CONSTRAINT "likes_idea_id_fkey" FOREIGN KEY ("idea_id") REFERENCES "ideas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "likes" ADD CONSTRAINT "likes_mind_id_fkey" FOREIGN KEY ("mind_id") REFERENCES "minds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follows" ADD CONSTRAINT "follows_follower_id_fkey" FOREIGN KEY ("follower_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follows" ADD CONSTRAINT "follows_followee_id_fkey" FOREIGN KEY ("followee_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_votes" ADD CONSTRAINT "community_votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_idea_id_fkey" FOREIGN KEY ("idea_id") REFERENCES "ideas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_mind_id_fkey" FOREIGN KEY ("mind_id") REFERENCES "minds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: Prisma does not model CHECK constraints.
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_body_length" CHECK (char_length("body") <= 5000);
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_counts" CHECK ("like_count" >= 0 AND "comment_count" >= 0);
ALTER TABLE "idea_images" ADD CONSTRAINT "idea_images_mime" CHECK ("mime" IN ('image/png', 'image/webp'));
ALTER TABLE "idea_images" ADD CONSTRAINT "idea_images_size" CHECK (octet_length("bytes") <= 1048576);
ALTER TABLE "minds" ADD CONSTRAINT "minds_body_length" CHECK (char_length("body") <= 1000);
ALTER TABLE "minds" ADD CONSTRAINT "minds_counts" CHECK ("like_count" >= 0 AND "comment_count" >= 0);
ALTER TABLE "comments" ADD CONSTRAINT "comments_body_length" CHECK (char_length("body") <= 2000);
ALTER TABLE "comments" ADD CONSTRAINT "comments_one_target" CHECK (num_nonnulls("idea_id", "mind_id") = 1);
ALTER TABLE "likes" ADD CONSTRAINT "likes_one_target" CHECK (num_nonnulls("idea_id", "mind_id") = 1);
ALTER TABLE "follows" ADD CONSTRAINT "follows_not_self" CHECK ("follower_id" <> "followee_id");
ALTER TABLE "reports" ADD CONSTRAINT "reports_one_target" CHECK (num_nonnulls("idea_id", "mind_id", "comment_id") = 1);
