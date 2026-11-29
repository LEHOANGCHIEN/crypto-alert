export type MappableCoin = { id: string; symbol: string; rank: number | null };
export type MappablePair = { symbol: string; baseAsset: string };

/**
 * Binance USDT pair → CoinGecko coin id (docs/DATA-SOURCES.md §1.3): an override wins; otherwise among the coins whose
 * `symbol` equals the base asset (case-insensitive) the one with the lowest `market_cap_rank` (no rank = last).
 * A coin is mapped to at most one pair (first pair by symbol wins); unmapped pairs are absent from the result.
 */
export function mapSymbols(coins: MappableCoin[], pairs: MappablePair[], overrides: Record<string, string>): Map<string, string> {
  const bySymbol = new Map<string, MappableCoin[]>();
  const byId = new Map<string, MappableCoin>();
  for (const c of coins) {
    byId.set(c.id, c);
    const k = c.symbol.toLowerCase();
    bySymbol.set(k, [...(bySymbol.get(k) ?? []), c]);
  }
  const result = new Map<string, string>();
  const used = new Set<string>();
  for (const pair of [...pairs].sort((a, b) => a.symbol.localeCompare(b.symbol))) {
    const base = pair.baseAsset.toUpperCase();
    let pick: MappableCoin | undefined;
    const overrideId = overrides[base];
    if (overrideId && byId.has(overrideId)) pick = byId.get(overrideId);
    else {
      pick = [...(bySymbol.get(base.toLowerCase()) ?? [])].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.id.localeCompare(b.id))[0];
    }
    if (pick && !used.has(pick.id)) {
      used.add(pick.id);
      result.set(pair.symbol, pick.id);
    }
  }
  return result;
}
