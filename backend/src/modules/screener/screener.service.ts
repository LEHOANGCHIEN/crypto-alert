import { Injectable, OnModuleInit } from '@nestjs/common';
import type { TechRating } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogService } from '../catalog/catalog.service';
import { DerivativesService } from '../derivatives/derivatives.service';
import { SymbolRegistry } from '../market/symbol-registry';
import { TickerStore } from '../market/ticker-store';
import { SourceStatusRegistry } from '../sources/source-status.registry';

const CACHE_MS = 30_000;

/** API.md §2 ScreenerRow */
export type ScreenerRow = {
  symbol: string;
  baseAsset: string;
  name: string | null;
  coingeckoId: string | null;
  category: string | null;
  lastPrice: number;
  change24hPct: number;
  quoteVolume: number;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  circulatingSupply: number | null;
  maxSupply: number | null;
  change7dPct: number | null;
  change30dPct: number | null;
  change1yPct: number | null;
  high52w: number | null;
  low52w: number | null;
  rsi14: number | null;
  sma50: number | null;
  sma200: number | null;
  techRating: TechRating | null;
  maRating: TechRating | null;
  oscRating: TechRating | null;
  fundingRate: number | null;
  openInterestUsd: number | null;
  liquidations24hUsd: number | null;
};

const n = (v: { toString(): string } | number | null | undefined): number | null => (v === null || v === undefined ? null : Number(v));

/**
 * One row per TRADING USDT pair: Binance price/volume (always) + catalog + indicators + derivatives (each `null` when its
 * source has nothing). Cached in memory for 30 s; rebuilt as soon as a source status or cache changes (the browser
 * overlays live ticks on top).
 */
@Injectable()
export class ScreenerService implements OnModuleInit {
  private cache: { at: number; rows: ScreenerRow[] } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tickers: TickerStore,
    private readonly symbols: SymbolRegistry,
    private readonly catalog: CatalogService,
    private readonly derivatives: DerivativesService,
    private readonly registry: SourceStatusRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.onChange(() => this.invalidate());
  }

  invalidate(): void {
    this.cache = null;
  }

  async get(): Promise<{ rows: ScreenerRow[]; updatedAt: string }> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return { rows: this.cache.rows, updatedAt: new Date(this.cache.at).toISOString() };
    const at = Date.now();
    const rows = await this.build();
    this.cache = { at, rows };
    return { rows, updatedAt: new Date(at).toISOString() };
  }

  private async build(): Promise<ScreenerRow[]> {
    const tickers = await this.tickers.list(); // MARKET_DATA_UNAVAILABLE when Binance has nothing
    const infos = new Map((await this.symbols.list()).map((s) => [s.symbol, s]));
    const coins = await this.catalog.byBinanceSymbol();
    const indicators = new Map((await this.prisma.indicatorSnapshot.findMany()).map((r) => [r.symbol, r]));
    const liquidations = await this.derivatives.liquidations24hBySymbol().catch(() => new Map<string, number>());
    return tickers.flatMap((t) => {
      const info = infos.get(t.symbol);
      if (!info) return [];
      const c = coins.get(t.symbol);
      const i = indicators.get(t.symbol);
      return [
        {
          symbol: t.symbol,
          baseAsset: info.baseAsset,
          name: c?.name ?? null,
          coingeckoId: c?.coingeckoId ?? null,
          category: c?.categories[0] ?? null,
          lastPrice: t.lastPrice,
          change24hPct: t.priceChangePercent,
          quoteVolume: t.quoteVolume,
          marketCapUsd: n(c?.marketCapUsd),
          fdvUsd: n(c?.fdvUsd),
          circulatingSupply: n(c?.circulatingSupply),
          maxSupply: n(c?.maxSupply),
          change7dPct: c?.change7dPct ?? null,
          change30dPct: c?.change30dPct ?? null,
          change1yPct: c?.change1yPct ?? null,
          high52w: n(i?.high52w),
          low52w: n(i?.low52w),
          rsi14: i?.rsi14 ?? null,
          sma50: n(i?.sma50),
          sma200: n(i?.sma200),
          techRating: i?.rating ?? null,
          maRating: i?.maRating ?? null,
          oscRating: i?.oscRating ?? null,
          fundingRate: this.derivatives.fundingRate(t.symbol),
          openInterestUsd: this.derivatives.openInterestUsd(t.symbol),
          liquidations24hUsd: liquidations.has(t.symbol) ? (liquidations.get(t.symbol) ?? null) : null,
        },
      ];
    });
  }
}
