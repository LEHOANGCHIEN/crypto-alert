import type { Ticker } from '../api/types';

/** Top `count` tickers by 24h change %: gainers = descending, losers = ascending (ties keep the input order). */
export function topMovers(tickers: Ticker[], kind: 'gainers' | 'losers', count: number): Ticker[] {
  const sign = kind === 'gainers' ? -1 : 1;
  return tickers
    .map((t, index) => ({ t, index }))
    .sort((a, b) => sign * (a.t.priceChangePercent - b.t.priceChangePercent) || a.index - b.index)
    .slice(0, count)
    .map((x) => x.t);
}
