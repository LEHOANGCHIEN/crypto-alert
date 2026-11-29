import type { ScreenerRow } from '../../../shared/api/types';
import { columnValue } from './columns';

/**
 * Filter vocabulary (URL values). The chips of AC-SCR-02 use the first values of each list; `lt1b`, `near`, `extreme`
 * exist for the presets of AC-SCR-03 (small-cap, near-52w-high/low, extreme-funding).
 */
export const FILTER_VALUES = {
  cap: ['lt100m', '100m-1b', '1b-10b', 'gt10b', 'lt1b'],
  ch24: ['gt10', 'gt5', 'gt0', 'lt0', 'ltm5', 'ltm10'],
  ch7d: ['gt10', 'gt5', 'gt0', 'lt0', 'ltm5', 'ltm10'],
  price: ['lt1', '1-100', 'gt100'],
  vol: ['gt1m', 'gt10m', 'gt100m'],
  rsi: ['lt30', '30-70', 'gt70'],
  funding: ['lt0', 'gt0', 'extreme'],
  near: ['high', 'low'],
} as const;

export type SingleFilterKey = keyof typeof FILTER_VALUES;
export type MultiFilterKey = 'rating' | 'cat';
export const SINGLE_KEYS = Object.keys(FILTER_VALUES) as SingleFilterKey[];
export const MULTI_KEYS: MultiFilterKey[] = ['rating', 'cat'];
export const RATING_VALUES = ['STRONG_SELL', 'SELL', 'NEUTRAL', 'BUY', 'STRONG_BUY'] as const;

export type Filters = { [K in SingleFilterKey]?: (typeof FILTER_VALUES)[K][number] } & { [K in MultiFilterKey]?: string[] };

/** AC-SCR-01 (7c): pairs below this 24h quote volume (USDT) are hidden unless `liquidity=all`. */
export const LOW_LIQUIDITY_USDT = 100_000;
export const isLowLiquidity = (r: ScreenerRow): boolean => r.quoteVolume < LOW_LIQUIDITY_USDT;

const M = 1e6;
const B = 1e9;
const inRange = (v: number | null, test: (x: number) => boolean) => v !== null && test(v);

const PREDICATES: { [K in SingleFilterKey]: Record<string, (row: ScreenerRow) => boolean> } = {
  cap: {
    lt100m: (r) => inRange(r.marketCapUsd, (x) => x < 100 * M),
    '100m-1b': (r) => inRange(r.marketCapUsd, (x) => x >= 100 * M && x < B),
    '1b-10b': (r) => inRange(r.marketCapUsd, (x) => x >= B && x < 10 * B),
    gt10b: (r) => inRange(r.marketCapUsd, (x) => x > 10 * B),
    lt1b: (r) => inRange(r.marketCapUsd, (x) => x < B),
  },
  ch24: change((r) => r.change24hPct),
  ch7d: change((r) => r.change7dPct),
  price: {
    lt1: (r) => r.lastPrice < 1,
    '1-100': (r) => r.lastPrice >= 1 && r.lastPrice <= 100,
    gt100: (r) => r.lastPrice > 100,
  },
  vol: {
    gt1m: (r) => r.quoteVolume > M,
    gt10m: (r) => r.quoteVolume > 10 * M,
    gt100m: (r) => r.quoteVolume > 100 * M,
  },
  rsi: {
    lt30: (r) => inRange(r.rsi14, (x) => x < 30),
    '30-70': (r) => inRange(r.rsi14, (x) => x >= 30 && x <= 70),
    gt70: (r) => inRange(r.rsi14, (x) => x > 70),
  },
  funding: {
    lt0: (r) => inRange(r.fundingRate, (x) => x < 0),
    gt0: (r) => inRange(r.fundingRate, (x) => x > 0),
    extreme: (r) => inRange(r.fundingRate, (x) => Math.abs(x) >= 0.0005), // |funding| ≥ 0.05 %
  },
  near: {
    high: (r) => r.high52w !== null && r.high52w > 0 && r.lastPrice >= 0.95 * r.high52w,
    low: (r) => r.low52w !== null && r.low52w > 0 && r.lastPrice <= 1.05 * r.low52w,
  },
};

function change(get: (r: ScreenerRow) => number | null): Record<string, (row: ScreenerRow) => boolean> {
  return {
    gt10: (r) => inRange(get(r), (x) => x > 10),
    gt5: (r) => inRange(get(r), (x) => x > 5),
    gt0: (r) => inRange(get(r), (x) => x > 0),
    lt0: (r) => inRange(get(r), (x) => x < 0),
    ltm5: (r) => inRange(get(r), (x) => x < -5),
    ltm10: (r) => inRange(get(r), (x) => x < -10),
  };
}

/** A row without data for a filtered column never matches that filter. */
export function matches(row: ScreenerRow, f: Filters): boolean {
  for (const k of SINGLE_KEYS) {
    const v = f[k];
    if (v !== undefined && !PREDICATES[k][v](row)) return false;
  }
  if (f.rating && f.rating.length > 0 && !(row.techRating !== null && f.rating.includes(row.techRating))) return false;
  if (f.cat && f.cat.length > 0 && !(row.category !== null && f.cat.includes(row.category))) return false;
  return true;
}

export const filterRows = (rows: ScreenerRow[], f: Filters): ScreenerRow[] => rows.filter((r) => matches(r, f));

export const hasFilters = (f: Filters): boolean => SINGLE_KEYS.some((k) => f[k] !== undefined) || MULTI_KEYS.some((k) => (f[k]?.length ?? 0) > 0);

/** Sort: numbers/strings, `null` always last whatever the direction. */
export function sortRows(rows: ScreenerRow[], sort: Parameters<typeof columnValue>[1], dir: 'asc' | 'desc'): ScreenerRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, v: columnValue(row, sort) }))
    .sort((a, b) => {
      if (a.v === null && b.v === null) return a.index - b.index;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      const c = typeof a.v === 'string' && typeof b.v === 'string' ? a.v.localeCompare(b.v) : (a.v as number) - (b.v as number);
      return c === 0 ? a.index - b.index : sign * c;
    })
    .map((x) => x.row);
}
