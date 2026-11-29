import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { CatalogService } from '../catalog/catalog.service';
import { CoinProfileService, type CapRange, type MarketCapHistoryPoint, type SymbolProfile } from '../catalog/coin-profile.service';
import { DerivativesService, type SymbolDerivatives } from '../derivatives/derivatives.service';
import { AllPairsStore, type PairTicker } from '../market/all-pairs.store';
import { CandleCacheService } from '../market/candle-cache.service';
import type { Candle, Ticker } from '../market/market.types';
import { MARKET_DATA_PROVIDER, type MarketDataProvider } from '../market/providers/market-data-provider.interface';
import { SymbolRegistry } from '../market/symbol-registry';
import { TickerStore } from '../market/ticker-store';
import { analyze, DAYS_52W, type TechGroupResult } from '../screener/rating';
import type { TechnicalsInterval } from './dto/symbols.dto';
import { computeSeasonals, SEASONAL_YEARS, type Seasonals } from './seasonals';

const DAY_MS = 86_400_000;
const TECHNICALS_CACHE_MS = 60_000;
const SEASONALS_CACHE_MS = 3_600_000;
const KLINE_LIMIT = 1000;
const VOLUME_AVG_DAYS = 30;

export type SymbolOverview = Ticker & {
  name: string | null;
  rank: number | null;
  category: string | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  circulatingSupply: number | null;
  maxSupply: number | null;
  athUsd: number | null;
  athChangePct: number | null;
  high52w: number | null;
  low52w: number | null;
  openInterestUsd: number | null;
  fundingRate: number | null;
  nextFundingTime: number | null;
  hasMarketCapHistory: boolean;
  volumeTodayQuote: number | null;
  volumeAvg30dQuote: number | null;
};

export type TechGroup = TechGroupResult;
export type Technicals = { interval: TechnicalsInterval; summary: TechGroup; movingAverages: TechGroup; oscillators: TechGroup; computedAt: number };

const nn = (v: { toString(): string } | number | null | undefined): number | null => (v === null || v === undefined ? null : Number(v));

/**
 * Everything the symbol page reads (API.md §3.13). It only reads memory, the DB and the candle cache: no CoinGecko or
 * Binance Futures call happens inside a request.
 */
@Injectable()
export class SymbolsService {
  private readonly technicalsCache = new Map<string, { at: number; value: Technicals }>();
  private readonly seasonalsCache = new Map<string, { at: number; value: Seasonals }>();

  constructor(
    private readonly registry: SymbolRegistry,
    private readonly tickers: TickerStore,
    private readonly allPairs: AllPairsStore,
    private readonly candles: CandleCacheService,
    @Inject(MARKET_DATA_PROVIDER) private readonly market: MarketDataProvider,
    private readonly catalog: CatalogService,
    private readonly profiles: CoinProfileService,
    private readonly derivatives: DerivativesService,
  ) {}

  async overview(symbol: string): Promise<SymbolOverview> {
    await this.registry.require(symbol);
    const ticker = await this.tickers.get(symbol);
    if (!ticker) throw new AppError('SYMBOL_NOT_FOUND');
    const [coin, daily, hasCap] = await Promise.all([this.catalog.coinOf(symbol), this.candles.getKlines(symbol, '1d', DAYS_52W), this.profiles.hasMarketCapHistory(symbol)]);
    const year = daily.slice(-DAYS_52W);
    const closed = daily.filter((c) => c.isClosed).slice(-VOLUME_AVG_DAYS);
    const open = daily[daily.length - 1];
    const ath = nn(coin?.athUsd);
    return {
      ...ticker,
      name: coin?.name ?? null,
      rank: coin?.marketCapRank ?? null,
      category: coin?.categories?.[0] ?? null,
      marketCapUsd: nn(coin?.marketCapUsd),
      fdvUsd: nn(coin?.fdvUsd),
      circulatingSupply: nn(coin?.circulatingSupply),
      maxSupply: nn(coin?.maxSupply),
      athUsd: ath,
      athChangePct: ath ? (ticker.lastPrice / ath - 1) * 100 : null,
      high52w: year.length > 0 ? Math.max(...year.map((c) => c.high)) : null,
      low52w: year.length > 0 ? Math.min(...year.map((c) => c.low)) : null,
      openInterestUsd: this.derivatives.openInterestUsd(symbol),
      fundingRate: this.derivatives.fundingRate(symbol),
      nextFundingTime: this.derivatives.nextFundingTime(symbol),
      hasMarketCapHistory: hasCap,
      volumeTodayQuote: open && !open.isClosed ? open.quoteVolume : null,
      volumeAvg30dQuote: closed.length > 0 ? closed.reduce((s, c) => s + c.quoteVolume, 0) / closed.length : null,
    };
  }

  async profile(symbol: string): Promise<SymbolProfile> {
    await this.registry.require(symbol);
    return this.profiles.profile(symbol);
  }

  async marketCapHistory(symbol: string, range: CapRange): Promise<MarketCapHistoryPoint[]> {
    await this.registry.require(symbol);
    return this.profiles.marketCapHistory(symbol, range);
  }

  /** SPEC §4.2 on 1000 klines of the interval (same `analyze` as the screener), cached 60 s per (symbol, interval). */
  async technicals(symbol: string, interval: TechnicalsInterval): Promise<Technicals> {
    await this.registry.require(symbol);
    const key = `${symbol}|${interval}`;
    const hit = this.technicalsCache.get(key);
    if (hit && Date.now() - hit.at < TECHNICALS_CACHE_MS) return hit.value;
    const candles = await this.candles.getKlines(symbol, interval, KLINE_LIMIT);
    const a = analyze(candles);
    const value: Technicals = { interval, summary: a.summary, movingAverages: a.movingAverages, oscillators: a.oscillators, computedAt: Date.now() };
    this.technicalsCache.set(key, { at: Date.now(), value });
    return value;
  }

  /** Monthly returns of the last 5 years from 1d klines: the newest 1000 through the candle cache, plus one older page when needed (≤ 2 requests). */
  async seasonals(symbol: string): Promise<Seasonals> {
    await this.registry.require(symbol);
    const hit = this.seasonalsCache.get(symbol);
    if (hit && Date.now() - hit.at < SEASONALS_CACHE_MS) return hit.value;
    const now = Date.now();
    const newest = await this.candles.getKlines(symbol, '1d', KLINE_LIMIT);
    const startYear = new Date(now).getUTCFullYear() - (SEASONAL_YEARS - 1);
    const from = Date.UTC(startYear, 0, 1) - DAY_MS; // one extra day: the last close of the previous December
    let all: Candle[] = newest;
    if (newest.length > 0 && newest[0].openTime > from) {
      const older = await this.market.getKlines(symbol, '1d', { limit: KLINE_LIMIT, endTime: newest[0].openTime - 1 });
      all = [...older.filter((c) => c.openTime < newest[0].openTime), ...newest];
    }
    const value = computeSeasonals(all, now);
    this.seasonalsCache.set(symbol, { at: now, value });
    return value;
  }

  async derivativesOf(symbol: string): Promise<SymbolDerivatives> {
    await this.registry.require(symbol);
    return this.derivatives.forSymbol(symbol);
  }

  /** Every spot pair of the same base asset (any quote), from the all-market stream store. */
  async pairs(symbol: string): Promise<PairTicker[]> {
    const info = await this.registry.require(symbol);
    return this.allPairs.forBase(info.baseAsset);
  }
}
