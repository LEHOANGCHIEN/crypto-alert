import type { ScreenerRow } from './screener.service';

/**
 * Backend port of the screener vocabulary of `frontend/src/features/screener/lib/{filters,columns,state}.ts`
 * (reviews/phase-7f-assistant.decision.md §2/§3): the same filter values, predicates, sort keys, null-last stable sort, low-liquidity
 * rule and URL order. Both sides are tested against `fixtures/screener-vocabulary.json`, so they cannot drift apart. `cat` is not
 * supported by text.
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
export const SINGLE_KEYS = Object.keys(FILTER_VALUES) as SingleFilterKey[];
export const RATING_VALUES = ['STRONG_SELL', 'SELL', 'NEUTRAL', 'BUY', 'STRONG_BUY'] as const;
export type RatingValue = (typeof RATING_VALUES)[number];

/** The table columns of the screener page, then the two hidden sort keys of the presets. */
export const SORT_IDS = [
  'coin', 'price', 'change24h', 'change7d', 'marketCap', 'volume24h', 'funding', 'rsi', 'techRating', 'category',
  'change30d', 'change1y', 'high52w', 'low52w', 'fromHigh52w', 'maRating', 'oscRating', 'sma50', 'sma200',
  'fdv', 'circulating', 'maxSupply', 'volMcap', 'openInterest', 'liquidations', 'absChange24h', 'absFunding',
] as const; // prettier-ignore
export type SortId = (typeof SORT_IDS)[number];
export type Dir = 'asc' | 'desc';

/** Text filters: the single keys plus `rating` (no `cat`). */
export type Filters = { [K in SingleFilterKey]?: (typeof FILTER_VALUES)[K][number] } & { rating?: RatingValue[] };

/** AC-SCR-01 (7c): pairs below this 24h quote volume (USDT) are hidden by default; filters work on the visible set. */
export const LOW_LIQUIDITY_USDT = 100_000;
export const isLowLiquidity = (r: Pick<ScreenerRow, 'quoteVolume'>): boolean => r.quoteVolume < LOW_LIQUIDITY_USDT;

const M = 1e6;
const B = 1e9;
const inRange = (v: number | null, test: (x: number) => boolean) => v !== null && test(v);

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

/** A row without data for a filtered column never matches that filter. */
export function matches(row: ScreenerRow, f: Filters): boolean {
  for (const k of SINGLE_KEYS) {
    const v = f[k];
    if (v !== undefined && !PREDICATES[k][v](row)) return false;
  }
  if (f.rating && f.rating.length > 0 && !(row.techRating !== null && f.rating.includes(row.techRating))) return false;
  return true;
}

const RATING_ORDER: Record<RatingValue, number> = { STRONG_SELL: 1, SELL: 2, NEUTRAL: 3, BUY: 4, STRONG_BUY: 5 };
const ratio = (a: number | null, b: number | null): number | null => (a === null || b === null || b === 0 ? null : a / b);

/** Value of a column for sorting (`null` = no data, sorted last). */
export function columnValue(row: ScreenerRow, id: SortId): number | string | null {
  switch (id) {
    case 'coin': return row.symbol;
    case 'price': return row.lastPrice;
    case 'change24h': return row.change24hPct;
    case 'absChange24h': return Math.abs(row.change24hPct);
    case 'change7d': return row.change7dPct;
    case 'change30d': return row.change30dPct;
    case 'change1y': return row.change1yPct;
    case 'marketCap': return row.marketCapUsd;
    case 'volume24h': return row.quoteVolume;
    case 'funding': return row.fundingRate;
    case 'absFunding': return row.fundingRate === null ? null : Math.abs(row.fundingRate);
    case 'rsi': return row.rsi14;
    case 'techRating': return row.techRating === null ? null : RATING_ORDER[row.techRating];
    case 'maRating': return row.maRating === null ? null : RATING_ORDER[row.maRating];
    case 'oscRating': return row.oscRating === null ? null : RATING_ORDER[row.oscRating];
    case 'category': return row.category;
    case 'high52w': return row.high52w;
    case 'low52w': return row.low52w;
    case 'fromHigh52w': { const r = ratio(row.lastPrice, row.high52w); return r === null ? null : (r - 1) * 100; }
    case 'sma50': return row.sma50;
    case 'sma200': return row.sma200;
    case 'fdv': return row.fdvUsd;
    case 'circulating': return row.circulatingSupply;
    case 'maxSupply': return row.maxSupply;
    case 'volMcap': return ratio(row.quoteVolume, row.marketCapUsd);
    case 'openInterest': return row.openInterestUsd;
    case 'liquidations': return row.liquidations24hUsd;
  }
} // prettier-ignore

/** Sort: numbers/strings, `null` always last whatever the direction; ties keep the input order. */
export function sortRows(rows: ScreenerRow[], sort: SortId, dir: Dir): ScreenerRow[] {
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

/** What `/screener` shows by default for these filters: low-liquidity pairs hidden, then filtered and sorted. */
export const screen = (rows: ScreenerRow[], f: Filters, sort: SortId, dir: Dir): ScreenerRow[] => sortRows(rows.filter((r) => !isLowLiquidity(r) && matches(r, f)), sort, dir);

/** The URL the page writes for a custom screen (`toSearchParams`): single keys in order, then `rating`, then `sort` and `dir`. */
export function screenerPath(f: Filters, sort: SortId, dir: Dir): string {
  const p = new URLSearchParams();
  for (const k of SINGLE_KEYS) if (f[k] !== undefined) p.set(k, f[k] as string);
  if (f.rating && f.rating.length > 0) p.set('rating', f.rating.join(','));
  p.set('sort', sort);
  p.set('dir', dir);
  return `/screener?${p.toString()}`;
}
