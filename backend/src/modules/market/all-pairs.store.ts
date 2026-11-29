import { Inject, Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import type { PairInfo, Ticker } from './market.types';
import { MARKET_DATA_PROVIDER, type MarketDataProvider } from './providers/market-data-provider.interface';
import { PriceBus } from './price-bus';
import { SymbolRegistry } from './symbol-registry';
import { TickerStore } from './ticker-store';

export type PairTicker = { symbol: string; quoteAsset: string; lastPrice: number; change24hPct: number; quoteVolume: number; quoteVolumeUsdt: number | null };

/**
 * Latest 24h ticker of EVERY spot pair (any quote asset), for the pairs tab of the symbol page (Phase 7c).
 * Fed by the `allTicker` PriceBus event, which the provider emits from the one existing upstream all-market stream
 * (no new connection, no polling); the pair list and the first values come from what `listSymbols` / `get24hTickers`
 * already fetched. `TickerStore` (USDT only) is unchanged.
 */
@Injectable()
export class AllPairsStore implements OnModuleInit, OnApplicationShutdown {
  private pairs = new Map<string, PairInfo>();
  private tickers = new Map<string, Ticker>();
  private offBus: (() => void) | null = null;

  constructor(
    @Inject(MARKET_DATA_PROVIDER) private readonly provider: MarketDataProvider,
    private readonly bus: PriceBus,
    private readonly registry: SymbolRegistry,
    private readonly usdtTickers: TickerStore,
  ) {}

  onModuleInit(): void {
    this.offBus = this.bus.on('allTicker', (t) => this.tickers.set(t.symbol, t));
  }

  onApplicationShutdown(): void {
    this.offBus?.();
    this.offBus = null;
  }

  /** Pull the provider's cached lists (never an upstream request); newer live values are kept. */
  sync(): void {
    this.pairs = new Map(this.provider.listAllPairs().map((p) => [p.symbol, p]));
    for (const t of this.provider.getAll24hTickers()) {
      const known = this.tickers.get(t.symbol);
      if (!known || t.eventTime >= known.eventTime) this.tickers.set(t.symbol, t);
    }
  }

  /** Every TRADING spot pair of `baseAsset` that has a ticker, sorted by USDT volume desc (null last, then by symbol). */
  async forBase(baseAsset: string): Promise<PairTicker[]> {
    await this.registry.list(); // makes sure the provider's lists are loaded
    this.sync();
    const usdt = this.usdtTickers.peek();
    const rows: PairTicker[] = [];
    for (const p of this.pairs.values()) {
      if (p.baseAsset !== baseAsset) continue;
      const t = this.tickers.get(p.symbol);
      if (!t) continue;
      rows.push({ symbol: p.symbol, quoteAsset: p.quoteAsset, lastPrice: t.lastPrice, change24hPct: t.priceChangePercent, quoteVolume: t.quoteVolume, quoteVolumeUsdt: toUsdt(p.quoteAsset, t.quoteVolume, usdt) });
    }
    return rows.sort((a, b) => (b.quoteVolumeUsdt ?? -1) - (a.quoteVolumeUsdt ?? -1) || (a.symbol < b.symbol ? -1 : 1));
  }
}

/** USDT quote → as is; any other quote → × last price of its own `<QUOTE>USDT` pair, else null (never assumed 1:1). */
export function toUsdt(quote: string, quoteVolume: number, usdt: ReadonlyMap<string, Ticker>): number | null {
  if (quote === 'USDT') return quoteVolume;
  const rate = usdt.get(`${quote}USDT`)?.lastPrice;
  return rate === undefined ? null : quoteVolume * rate;
}
