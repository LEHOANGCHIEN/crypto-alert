export type PremiumIndexItem = { symbol: string; markPrice: number; fundingRate: number; nextFundingTime: number | null };
/** One value per UTC day (`day` = `YYYY-MM-DD`), Phase 7c history series. */
export type DailyPoint = { day: string; value: number };
export type FuturesTicker = { symbol: string; quoteVolume: number };
export type ForceOrder = { symbol: string; side: 'BUY' | 'SELL'; usd: number; at: number };

/** The only place that knows Binance USDⓈ-M Futures (CLAUDE.md rule 7). Real and mock implementations. */
export interface DerivativesProvider {
  readonly name: 'binance-futures' | 'mock';
  getPremiumIndex(): Promise<PremiumIndexItem[]>;
  getFuturesTickers(): Promise<FuturesTicker[]>;
  /** Open interest of one contract in base-asset units. */
  getOpenInterest(symbol: string): Promise<number>;
  /** Latest global long/short account ratio (period 5m), null when Binance has none. */
  getLongShortRatio(symbol: string): Promise<number | null>;
  /** Open interest in USD per day (`/futures/data/openInterestHist`, period 1d), ascending; `days` ≤ 500. */
  getOpenInterestHistory(symbol: string, days: number): Promise<DailyPoint[]>;
  /** Daily mean of the funding rate (`/fapi/v1/fundingRate`, 3 settlements per day), ascending. */
  getFundingHistory(symbol: string, days: number): Promise<DailyPoint[]>;
  /** Global long/short account ratio per day (`/futures/data/globalLongShortAccountRatio`, period 1d), ascending. */
  getLongShortHistory(symbol: string, days: number): Promise<DailyPoint[]>;
  /** Liquidation (force order) stream. Returns the unsubscribe function. */
  subscribeLiquidations(onOrder: (order: ForceOrder) => void): () => void;
}

export const DERIVATIVES_PROVIDER = Symbol('DERIVATIVES_PROVIDER');

/** Perpetual USDT contracts only: `BTCUSDT`, not delivery contracts such as `BTCUSDT_261225`. */
export const isPerpUsdt = (symbol: string): boolean => /^[A-Z0-9]+USDT$/.test(symbol);

/** Contracts whose open interest we track: top N perps by 24h futures quote volume. */
export const TRACKED_CONTRACTS = 100;
export const RATIO_SYMBOLS = ['BTCUSDT', 'ETHUSDT'] as const;
