-- CreateEnum
CREATE TYPE "fear_greed_class" AS ENUM ('EXTREME_FEAR', 'FEAR', 'NEUTRAL', 'GREED', 'EXTREME_GREED');

-- CreateEnum
CREATE TYPE "tech_rating" AS ENUM ('STRONG_SELL', 'SELL', 'NEUTRAL', 'BUY', 'STRONG_BUY');

-- CreateTable
CREATE TABLE "coin_catalog" (
    "coingecko_id" VARCHAR(100) NOT NULL,
    "symbol" VARCHAR(30) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "binance_symbol" VARCHAR(20),
    "market_cap_rank" INTEGER,
    "price_usd" DECIMAL(38,12),
    "market_cap_usd" DECIMAL(38,12),
    "fdv_usd" DECIMAL(38,12),
    "volume_24h_usd" DECIMAL(38,12),
    "circulating_supply" DECIMAL(38,12),
    "total_supply" DECIMAL(38,12),
    "max_supply" DECIMAL(38,12),
    "ath_usd" DECIMAL(38,12),
    "change_24h_pct" DOUBLE PRECISION,
    "change_7d_pct" DOUBLE PRECISION,
    "change_30d_pct" DOUBLE PRECISION,
    "change_1y_pct" DOUBLE PRECISION,
    "sparkline_7d" JSONB NOT NULL DEFAULT '[]',
    "categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "coin_catalog_pkey" PRIMARY KEY ("coingecko_id")
);

-- CreateTable
CREATE TABLE "market_snapshots" (
    "id" SERIAL NOT NULL,
    "taken_at" TIMESTAMPTZ(3) NOT NULL,
    "total_market_cap_usd" DECIMAL(38,12) NOT NULL,
    "total_volume_usd" DECIMAL(38,12) NOT NULL,
    "btc_dominance" DOUBLE PRECISION NOT NULL,
    "eth_dominance" DOUBLE PRECISION NOT NULL,
    "stablecoin_market_cap_usd" DECIMAL(38,12),
    "market_cap_change_24h_pct" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "market_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fear_greed_daily" (
    "day" DATE NOT NULL,
    "value" INTEGER NOT NULL,
    "classification" "fear_greed_class" NOT NULL,

    CONSTRAINT "fear_greed_daily_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "liquidation_buckets" (
    "symbol" VARCHAR(20) NOT NULL,
    "hour_start" TIMESTAMPTZ(3) NOT NULL,
    "long_usd" DECIMAL(38,12) NOT NULL DEFAULT 0,
    "short_usd" DECIMAL(38,12) NOT NULL DEFAULT 0,

    CONSTRAINT "liquidation_buckets_pkey" PRIMARY KEY ("symbol","hour_start")
);

-- CreateTable
CREATE TABLE "indicator_snapshots" (
    "symbol" VARCHAR(20) NOT NULL,
    "computed_at" TIMESTAMPTZ(3) NOT NULL,
    "rsi14" DOUBLE PRECISION,
    "sma50" DECIMAL(24,8),
    "sma200" DECIMAL(24,8),
    "ma_score" DOUBLE PRECISION,
    "osc_score" DOUBLE PRECISION,
    "rating" "tech_rating",
    "ma_rating" "tech_rating",
    "osc_rating" "tech_rating",
    "high_52w" DECIMAL(24,8),
    "low_52w" DECIMAL(24,8),

    CONSTRAINT "indicator_snapshots_pkey" PRIMARY KEY ("symbol")
);

-- CreateTable
CREATE TABLE "source_call_counters" (
    "source" VARCHAR(30) NOT NULL,
    "day" DATE NOT NULL,
    "calls" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "source_call_counters_pkey" PRIMARY KEY ("source","day")
);

-- CreateIndex
CREATE UNIQUE INDEX "coin_catalog_binance_symbol_key" ON "coin_catalog"("binance_symbol");

-- CreateIndex
CREATE INDEX "coin_catalog_market_cap_rank_idx" ON "coin_catalog"("market_cap_rank");

-- CreateIndex
CREATE UNIQUE INDEX "market_snapshots_taken_at_key" ON "market_snapshots"("taken_at");

-- CreateIndex
CREATE INDEX "liquidation_buckets_hour_start_idx" ON "liquidation_buckets"("hour_start");

ALTER TABLE "fear_greed_daily" ADD CONSTRAINT "fear_greed_daily_value_range" CHECK ("value" BETWEEN 0 AND 100);
