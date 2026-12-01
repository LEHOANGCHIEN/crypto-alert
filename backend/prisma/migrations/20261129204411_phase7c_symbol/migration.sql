-- CreateTable
CREATE TABLE "coin_profiles" (
    "coingecko_id" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "homepage_url" VARCHAR(500),
    "source_code_url" VARCHAR(500),
    "explorer_url" VARCHAR(500),
    "whitepaper_url" VARCHAR(500),
    "hashing_algorithm" VARCHAR(100),
    "genesis_date" DATE,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "coin_profiles_pkey" PRIMARY KEY ("coingecko_id")
);

-- CreateTable
CREATE TABLE "coin_market_cap_daily" (
    "coingecko_id" VARCHAR(100) NOT NULL,
    "day" DATE NOT NULL,
    "market_cap_usd" DECIMAL(38,12) NOT NULL,

    CONSTRAINT "coin_market_cap_daily_pkey" PRIMARY KEY ("coingecko_id","day")
);

-- CreateTable
CREATE TABLE "derivatives_daily" (
    "symbol" VARCHAR(20) NOT NULL,
    "day" DATE NOT NULL,
    "open_interest_usd" DECIMAL(38,12),
    "funding_rate_avg" DOUBLE PRECISION,
    "long_short_ratio" DOUBLE PRECISION,

    CONSTRAINT "derivatives_daily_pkey" PRIMARY KEY ("symbol","day")
);

-- Weekly candles (Phase 7c): the candles cache accepts interval '1w'.
ALTER TABLE "candles" DROP CONSTRAINT "candles_interval_valid";
ALTER TABLE "candles" ADD CONSTRAINT "candles_interval_valid" CHECK ("interval" IN ('1m','5m','15m','1h','4h','1d','1w'));

-- No Prisma relations in this schema: foreign keys are raw SQL.
ALTER TABLE "coin_profiles" ADD CONSTRAINT "coin_profiles_coin_fk" FOREIGN KEY ("coingecko_id") REFERENCES "coin_catalog"("coingecko_id") ON DELETE CASCADE;
ALTER TABLE "coin_market_cap_daily" ADD CONSTRAINT "coin_market_cap_daily_coin_fk" FOREIGN KEY ("coingecko_id") REFERENCES "coin_catalog"("coingecko_id") ON DELETE CASCADE;
