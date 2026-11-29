import type { KlineInterval } from '../../../shared/api/types';

/** Range buttons of the overview chart (AC-COIN-02/03): default 1M. */
export const RANGES = ['24h', '1W', '1M', '3M', '6M', 'YTD', '1Y', '5Y', '10Y', 'All'] as const;
export type Range = (typeof RANGES)[number];
export const DEFAULT_RANGE: Range = '1M';

/** Market-cap mode (AC-SYM-01): only these ranges have data (`GET /symbols/:symbol/market-cap-history`). */
export const CAP_RANGES = ['1M', '3M', '6M', 'YTD', '1Y'] as const;
export type CapRange = (typeof CAP_RANGES)[number];
export const isCapRange = (r: Range): r is CapRange => (CAP_RANGES as readonly string[]).includes(r);

export type KlineQuery = { interval: KlineInterval; limit: number };

/** The klines the area chart requests for a range (AC-COIN-02). `ytdDays` = whole days since 1 Jan in the user's timezone. */
export function chartQuery(range: Range, ytdDays: number): KlineQuery {
  switch (range) {
    case '24h':
      return { interval: '5m', limit: 288 };
    case '1W':
      return { interval: '1h', limit: 168 };
    case '1M':
      return { interval: '4h', limit: 180 };
    case '3M':
      return { interval: '1d', limit: 90 };
    case '6M':
      return { interval: '1d', limit: 180 };
    case 'YTD':
      return { interval: '1d', limit: Math.min(365, Math.max(1, ytdDays)) };
    case '1Y':
      return { interval: '1d', limit: 365 };
    case '5Y':
      return { interval: '1w', limit: 260 };
    case '10Y':
      return { interval: '1w', limit: 520 };
    case 'All':
      return { interval: '1w', limit: 1000 };
  }
}

/** Shared queries behind the range buttons' performance and the 52-week stats; daily ranges are slices of the last 365 daily candles, weekly ones of the last 1000 weekly candles. */
export const DAILY_BASE: KlineQuery = { interval: '1d', limit: 365 };
export const WEEKLY_BASE: KlineQuery = { interval: '1w', limit: 1000 };
export const TILE_BASES: KlineQuery[] = [
  { interval: '5m', limit: 288 },
  { interval: '1h', limit: 168 },
  { interval: '4h', limit: 180 },
  DAILY_BASE,
  WEEKLY_BASE,
];

/** Which base query a range's performance reads and how many of its last candles belong to the range. */
export function tileSource(range: Range, ytdDays: number): { base: KlineQuery; count: number } {
  const own = chartQuery(range, ytdDays);
  if (own.interval === '1d') return { base: DAILY_BASE, count: own.limit };
  if (own.interval === '1w') return { base: WEEKLY_BASE, count: own.limit };
  return { base: own, count: own.limit };
}

export const queryId = (q: KlineQuery): string => `${q.interval}:${q.limit}`;
