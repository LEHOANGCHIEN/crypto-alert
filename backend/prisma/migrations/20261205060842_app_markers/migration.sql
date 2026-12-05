-- CreateTable
CREATE TABLE "app_markers" (
    "key" VARCHAR(100) NOT NULL,
    "done_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_markers_pkey" PRIMARY KEY ("key")
);
