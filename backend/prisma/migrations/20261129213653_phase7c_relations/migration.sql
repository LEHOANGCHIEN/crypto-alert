-- DropForeignKey
ALTER TABLE "coin_market_cap_daily" DROP CONSTRAINT "coin_market_cap_daily_coin_fk";

-- DropForeignKey
ALTER TABLE "coin_profiles" DROP CONSTRAINT "coin_profiles_coin_fk";

-- AddForeignKey
ALTER TABLE "coin_profiles" ADD CONSTRAINT "coin_profiles_coingecko_id_fkey" FOREIGN KEY ("coingecko_id") REFERENCES "coin_catalog"("coingecko_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coin_market_cap_daily" ADD CONSTRAINT "coin_market_cap_daily_coingecko_id_fkey" FOREIGN KEY ("coingecko_id") REFERENCES "coin_catalog"("coingecko_id") ON DELETE CASCADE ON UPDATE CASCADE;
