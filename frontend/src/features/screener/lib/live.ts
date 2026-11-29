import type { ScreenerRow, Ticker } from '../../../shared/api/types';

/** Binance is the source of truth for price, 24h change and volume: live ticks replace the values of the REST snapshot. */
export function overlayLive(rows: ScreenerRow[], tickers: Ticker[] | undefined): ScreenerRow[] {
  if (!tickers) return rows;
  const bySymbol = new Map(tickers.map((t) => [t.symbol, t]));
  return rows.map((r) => {
    const t = bySymbol.get(r.symbol);
    return t && (t.lastPrice !== r.lastPrice || t.priceChangePercent !== r.change24hPct || t.quoteVolume !== r.quoteVolume)
      ? { ...r, lastPrice: t.lastPrice, change24hPct: t.priceChangePercent, quoteVolume: t.quoteVolume }
      : r;
  });
}
