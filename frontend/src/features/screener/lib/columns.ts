import type { ScreenerRow, TechRating } from '../../../shared/api/types';

export type TabId = 'overview' | 'performance' | 'technicals' | 'valuation' | 'derivatives';

export type ColumnId =
  | 'coin' | 'price' | 'change24h' | 'change7d' | 'change30d' | 'change1y' | 'marketCap' | 'volume24h' | 'funding' | 'rsi' | 'techRating' | 'category'
  | 'high52w' | 'low52w' | 'fromHigh52w' | 'maRating' | 'oscRating' | 'sma50' | 'sma200' | 'fdv' | 'circulating' | 'maxSupply' | 'volMcap'
  | 'openInterest' | 'liquidations';

/** Columns per tab (AC-SCR-01). */
export const TAB_COLUMNS: Record<TabId, ColumnId[]> = {
  overview: ['coin', 'price', 'change24h', 'change7d', 'marketCap', 'volume24h', 'funding', 'rsi', 'techRating', 'category'],
  performance: ['coin', 'price', 'change24h', 'change7d', 'change30d', 'change1y', 'high52w', 'low52w', 'fromHigh52w'],
  technicals: ['coin', 'techRating', 'maRating', 'oscRating', 'rsi', 'sma50', 'sma200'],
  valuation: ['coin', 'marketCap', 'fdv', 'circulating', 'maxSupply', 'volMcap'],
  derivatives: ['coin', 'funding', 'openInterest', 'liquidations'],
};
export const TABS = Object.keys(TAB_COLUMNS) as TabId[];

/** Sort keys: every column plus the hidden `absChange24h` (top-movers) and `absFunding` (extreme-funding) of the presets. */
export type SortId = ColumnId | 'absChange24h' | 'absFunding';

export const RATING_ORDER: Record<TechRating, number> = { STRONG_SELL: 1, SELL: 2, NEUTRAL: 3, BUY: 4, STRONG_BUY: 5 };

const ratio = (a: number | null, b: number | null): number | null => (a === null || b === null || b === 0 ? null : a / b);

/** Value of a column for sorting and filtering (`null` = no data, shown "—", sorted last). */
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
}
