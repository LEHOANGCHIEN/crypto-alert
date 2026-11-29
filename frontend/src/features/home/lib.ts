import type { Ticker } from '../../shared/api/types';
import { topMovers as topMoversOf } from '../../shared/market/movers';

export const SUMMARY_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT'] as const;
export const MOVERS_COUNT = 6;

/** Top 6 gainers / losers of the home page (AC-SITE-01). */
export const topMovers = (tickers: Ticker[], kind: 'gainers' | 'losers', count = MOVERS_COUNT): Ticker[] => topMoversOf(tickers, kind, count);
