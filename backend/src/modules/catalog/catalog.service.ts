import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppError } from '../../common/app-error';
import { PrismaService } from '../../prisma/prisma.service';
import { SymbolRegistry } from '../market/symbol-registry';
import { TickerStore } from '../market/ticker-store';
import { BUDGET_EXHAUSTED } from '../sources/call-budget.service';
import { SourceStatusRegistry } from '../sources/source-status.registry';
import { errorCode } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { CATALOG_PROVIDER, CATEGORY_KEYS, COINGECKO_CATEGORY_IDS, type CatalogProvider, type MarketCoin } from './catalog.types';
import { loadSnapshotFixture } from './providers/mock/mock-catalog.provider';
import { mapSymbols } from './symbol-mapping';
import { SYMBOL_OVERRIDES } from './symbol-overrides';

const HOUR_MS = 3_600_000;
const MAX_HISTORY_POINTS = 400;
const RANGE_MS = { '1D': 24 * HOUR_MS, '1W': 7 * 24 * HOUR_MS, '1M': 30 * 24 * HOUR_MS } as const;
export type HistoryRange = keyof typeof RANGE_MS | 'ALL';

export type GlobalMarket = {
  totalMarketCapUsd: number;
  marketCapChange24hPct: number;
  totalVolumeUsd: number;
  volumeChange24hPct: number | null;
  btcDominance: number;
  ethDominance: number;
  stablecoinMarketCapUsd: number | null;
  stablecoinChange24hPct: number | null;
  updatedAt: string;
};
export type GlobalHistoryPoint = { t: number; totalMarketCapUsd: number; totalVolumeUsd: number; btcDominance: number; ethDominance: number; stablecoinMarketCapUsd: number | null };
export type CatalogCoin = {
  id: string;
  symbol: string;
  name: string;
  rank: number | null;
  binanceSymbol: string | null;
  priceUsd: number | null;
  change24hPct: number | null;
  change7dPct: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  sparkline7d: number[];
  categories: string[];
};
export type TrendingCoin = { binanceSymbol: string; name: string; rank: number | null };

const n = (v: Prisma.Decimal | number | null | undefined): number | null => (v === null || v === undefined ? null : Number(v));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Reads the CoinGecko cache (DB / memory) and refreshes it from the provider (docs/DATA-SOURCES.md §1).
 * Request handlers only call the `get*` methods; the `refresh*` methods are called by jobs and never throw.
 */
@Injectable()
export class CatalogService implements OnModuleInit {
  private readonly logger = new Logger('Catalog');
  /** Trending and the stablecoin category are not tables of their own: memory, refetched at boot (1 call each). */
  private trending: { id: string; name: string }[] | null = null;
  private stablecoin: { capUsd: number | null; change24hPct: number | null } | null = null;
  private warnedCategories = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CATALOG_PROVIDER) private readonly provider: CatalogProvider,
    private readonly registry: SourceStatusRegistry,
    private readonly tickers: TickerStore,
    private readonly symbols: SymbolRegistry,
    private readonly resets: TestResetRegistry,
  ) {}

  async onModuleInit(): Promise<void> {
    this.registry.registerCacheClearer('catalog', async () => {
      await this.prisma.$transaction([this.prisma.coinCatalog.deleteMany(), this.prisma.marketSnapshot.deleteMany()]);
      this.trending = null;
      this.stablecoin = null;
    });
    // POST /test/reset: fixtures → tables / memory (the snapshot fixture ends at "now" and carries the mock global values).
    this.resets.register(async () => {
      await this.loadSnapshotFixture();
      await this.refreshMarkets(1);
      await this.refreshMarkets(2);
      await this.refreshCategories();
      await this.refreshCategoryMembers();
      await this.refreshTrending();
      this.registry.success('catalog');
    });
    try {
      if ((await this.prisma.coinCatalog.count()) > 0 && (await this.prisma.marketSnapshot.count()) > 0) this.registry.success('catalog', (await this.latestSnapshotTime()) ?? new Date());
    } catch {
      /* db not ready: jobs report later */
    }
  }

  // ---------------------------------------------------------------- reads (API.md §3.9)

  async getGlobal(): Promise<GlobalMarket> {
    const latest = await this.prisma.marketSnapshot.findFirst({ orderBy: { takenAt: 'desc' } });
    if (!latest) throw new AppError('SOURCE_UNAVAILABLE');
    const ref = await this.snapshotAround(latest.takenAt, 24 * HOUR_MS);
    const volume = n(latest.totalVolumeUsd)!;
    const refVolume = n(ref?.totalVolumeUsd);
    // The in-memory category value is fresher than the snapshot, which may predate the first catalog-categories run.
    const stable = this.stablecoin?.capUsd ?? n(latest.stablecoinMarketCapUsd);
    const refStable = n(ref?.stablecoinMarketCapUsd);
    const stableChange = this.stablecoin?.change24hPct ?? (stable !== null && refStable ? ((stable - refStable) / refStable) * 100 : null);
    return {
      totalMarketCapUsd: n(latest.totalMarketCapUsd)!,
      marketCapChange24hPct: latest.marketCapChange24hPct,
      totalVolumeUsd: volume,
      volumeChange24hPct: refVolume ? ((volume - refVolume) / refVolume) * 100 : null,
      btcDominance: latest.btcDominance,
      ethDominance: latest.ethDominance,
      stablecoinMarketCapUsd: stable,
      stablecoinChange24hPct: stableChange,
      updatedAt: latest.takenAt.toISOString(),
    };
  }

  /** Snapshot closest to `target` ms before `at`, within ±1 h (the "23–25 h old" rule). */
  private async snapshotAround(at: Date, target: number) {
    const rows = await this.prisma.marketSnapshot.findMany({
      where: { takenAt: { gte: new Date(at.getTime() - target - HOUR_MS), lte: new Date(at.getTime() - target + HOUR_MS) } },
    });
    return rows.sort((a, b) => Math.abs(at.getTime() - a.takenAt.getTime() - target) - Math.abs(at.getTime() - b.takenAt.getTime() - target))[0];
  }

  async getHistory(range: HistoryRange): Promise<GlobalHistoryPoint[]> {
    const latest = await this.prisma.marketSnapshot.findFirst({ orderBy: { takenAt: 'desc' } });
    if (!latest) return [];
    const where = range === 'ALL' ? {} : { takenAt: { gte: new Date(latest.takenAt.getTime() - RANGE_MS[range]) } };
    const rows = await this.prisma.marketSnapshot.findMany({ where, orderBy: { takenAt: 'asc' } });
    const points = rows.map((r) => ({
      t: r.takenAt.getTime(),
      totalMarketCapUsd: n(r.totalMarketCapUsd)!,
      totalVolumeUsd: n(r.totalVolumeUsd)!,
      btcDominance: r.btcDominance,
      ethDominance: r.ethDominance,
      stablecoinMarketCapUsd: n(r.stablecoinMarketCapUsd),
    }));
    return bucketAverage(points, MAX_HISTORY_POINTS);
  }

  async getCoins(limit: number): Promise<CatalogCoin[]> {
    const rows = await this.prisma.coinCatalog.findMany({ where: { marketCapRank: { not: null } }, orderBy: { marketCapRank: 'asc' }, take: limit });
    if (rows.length === 0) throw new AppError('SOURCE_UNAVAILABLE');
    const live = this.tickers.peek();
    return rows.map((r) => {
      const t = r.binanceSymbol ? live.get(r.binanceSymbol) : undefined;
      return {
        id: r.coingeckoId,
        symbol: r.symbol.toUpperCase(),
        name: r.name,
        rank: r.marketCapRank,
        binanceSymbol: r.binanceSymbol,
        // Binance is the source of truth for every pair price shown (docs/DATA-SOURCES.md §1.4).
        priceUsd: t ? t.lastPrice : n(r.priceUsd),
        change24hPct: t ? t.priceChangePercent : r.change24hPct,
        change7dPct: r.change7dPct,
        marketCapUsd: n(r.marketCapUsd),
        volume24hUsd: n(r.volume24hUsd),
        sparkline7d: Array.isArray(r.sparkline7d) ? (r.sparkline7d as number[]) : [],
        categories: r.categories,
      };
    });
  }

  async getTrending(): Promise<TrendingCoin[]> {
    if (this.trending === null) throw new AppError('SOURCE_UNAVAILABLE');
    const rows = await this.prisma.coinCatalog.findMany({ where: { coingeckoId: { in: this.trending.map((t) => t.id) }, binanceSymbol: { not: null } } });
    const byId = new Map(rows.map((r) => [r.coingeckoId, r]));
    return this.trending.flatMap((t) => {
      const r = byId.get(t.id);
      return r?.binanceSymbol ? [{ binanceSymbol: r.binanceSymbol, name: r.name, rank: r.marketCapRank }] : [];
    }).slice(0, 6);
  }

  /** Catalog rows by Binance symbol, for the screener. */
  /** The CoinGecko row mapped to a Binance USDT pair, or null (unmapped pair / empty cache). */
  coinOf(symbol: string) {
    return this.prisma.coinCatalog.findUnique({ where: { binanceSymbol: symbol } });
  }

  async byBinanceSymbol() {
    const rows = await this.prisma.coinCatalog.findMany({ where: { binanceSymbol: { not: null } } });
    return new Map(rows.map((r) => [r.binanceSymbol!, r]));
  }

  // ---------------------------------------------------------------- staleness (boot catch-up)

  private async latestSnapshotTime(): Promise<Date | null> {
    return (await this.prisma.marketSnapshot.findFirst({ orderBy: { takenAt: 'desc' } }))?.takenAt ?? null;
  }

  async globalAgeMs(): Promise<number> {
    const t = await this.latestSnapshotTime();
    return t ? Date.now() - t.getTime() : Infinity;
  }

  async marketsAgeMs(page: 1 | 2): Promise<number> {
    const row = await this.prisma.coinCatalog.findFirst({ where: { marketCapRank: page === 1 ? { gte: 1, lte: 250 } : { gte: 251, lte: 500 } }, orderBy: { updatedAt: 'desc' } });
    return row ? Date.now() - row.updatedAt.getTime() : Infinity;
  }

  hasCategories(): boolean {
    return this.stablecoin !== null;
  }

  async hasCategoryMembers(): Promise<boolean> {
    return (await this.prisma.coinCatalog.count({ where: { NOT: { categories: { isEmpty: true } } } })) > 0;
  }

  hasTrending(): boolean {
    return this.trending !== null;
  }

  // ---------------------------------------------------------------- refreshes (jobs; never throw)

  /** Runs one dataset refresh and reports to the source registry: success, or the failure with `stale`/`unavailable`. */
  private async guarded(key: string, hasCache: () => Promise<boolean>, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
      this.registry.success('catalog', new Date(), key);
    } catch (e) {
      const code = errorCode(e);
      if (code === 'UNCONFIGURED' || code === BUDGET_EXHAUSTED) return; // the registry already says so; no log spam
      this.registry.failure('catalog', e, await hasCache().catch(() => false), key);
      this.logger.warn(`${key} failed (${code})`);
    }
  }

  refreshGlobal(): Promise<void> {
    return this.guarded('catalog-global', async () => (await this.latestSnapshotTime()) !== null, async () => {
      const g = await this.provider.getGlobal();
      if (!this.stablecoin) await this.restoreStablecoin();
      await this.prisma.marketSnapshot.create({
        data: {
          takenAt: new Date(),
          totalMarketCapUsd: g.totalMarketCapUsd,
          totalVolumeUsd: g.totalVolumeUsd,
          btcDominance: g.btcDominance,
          ethDominance: g.ethDominance,
          stablecoinMarketCapUsd: this.stablecoin?.capUsd ?? null,
          marketCapChange24hPct: g.marketCapChange24hPct,
        },
      });
    });
  }

  /** After a redeploy the stablecoin cap is still in the last snapshot. */
  private async restoreStablecoin(): Promise<void> {
    const last = await this.prisma.marketSnapshot.findFirst({ where: { stablecoinMarketCapUsd: { not: null } }, orderBy: { takenAt: 'desc' } });
    if (last) this.stablecoin = { capUsd: n(last.stablecoinMarketCapUsd), change24hPct: null };
  }

  refreshMarkets(page: 1 | 2): Promise<void> {
    return this.guarded(`catalog-markets-${page}`, async () => (await this.prisma.coinCatalog.count()) > 0, async () => {
      const coins = await this.provider.getMarkets(page);
      await this.storeMarkets(coins, page === 1 ? [1, 250] : [251, 500]);
      await this.applySymbolMapping();
    });
  }

  private async storeMarkets(coins: MarketCoin[], [lo, hi]: [number, number]): Promise<void> {
    const ids = coins.map((c) => c.id);
    await this.prisma.$transaction([
      // Coins that fell out of this page's rank range lose their rank (no duplicate ranks).
      this.prisma.coinCatalog.updateMany({ where: { marketCapRank: { gte: lo, lte: hi }, coingeckoId: { notIn: ids } }, data: { marketCapRank: null } }),
      ...coins.map((c) => {
        const data = {
          symbol: c.symbol,
          name: c.name,
          marketCapRank: c.rank,
          priceUsd: c.priceUsd,
          marketCapUsd: c.marketCapUsd,
          fdvUsd: c.fdvUsd,
          volume24hUsd: c.volume24hUsd,
          circulatingSupply: c.circulatingSupply,
          totalSupply: c.totalSupply,
          maxSupply: c.maxSupply,
          athUsd: c.athUsd,
          change24hPct: c.change24hPct,
          change7dPct: c.change7dPct,
          change30dPct: c.change30dPct,
          change1yPct: c.change1yPct,
          sparkline7d: c.sparkline7d,
        };
        return this.prisma.coinCatalog.upsert({ where: { coingeckoId: c.id }, create: { coingeckoId: c.id, ...data }, update: data });
      }),
    ]);
  }

  /** Binance pair ↔ CoinGecko coin (docs/DATA-SOURCES.md §1.3); needs the spot symbol list, skipped while it is not loaded. */
  async applySymbolMapping(): Promise<void> {
    let pairs;
    try {
      pairs = await this.symbols.list();
    } catch {
      return;
    }
    const coins = await this.prisma.coinCatalog.findMany({ select: { coingeckoId: true, symbol: true, marketCapRank: true, binanceSymbol: true } });
    const mapping = mapSymbols(coins.map((c) => ({ id: c.coingeckoId, symbol: c.symbol, rank: c.marketCapRank })), pairs, SYMBOL_OVERRIDES);
    const desired = new Map([...mapping.entries()].map(([pair, id]) => [id, pair]));
    const changes = coins.filter((c) => (desired.get(c.coingeckoId) ?? null) !== c.binanceSymbol);
    if (changes.length === 0) return;
    // First free every symbol that changes owner (binance_symbol is unique), then assign.
    await this.prisma.$transaction([
      ...changes.filter((c) => c.binanceSymbol !== null).map((c) => this.prisma.coinCatalog.update({ where: { coingeckoId: c.coingeckoId }, data: { binanceSymbol: null } })),
      ...changes.filter((c) => desired.has(c.coingeckoId)).map((c) => this.prisma.coinCatalog.update({ where: { coingeckoId: c.coingeckoId }, data: { binanceSymbol: desired.get(c.coingeckoId)! } })),
    ]);
  }

  refreshCategories(): Promise<void> {
    return this.guarded('catalog-categories', async () => this.stablecoin !== null, async () => {
      const cats = await this.provider.getCategoriesSummary();
      const stable = cats.find((c) => c.id === COINGECKO_CATEGORY_IDS.stablecoin);
      this.stablecoin = { capUsd: stable?.marketCapUsd ?? this.stablecoin?.capUsd ?? null, change24hPct: stable?.marketCapChange24hPct ?? null };
      // Self-check of our category ids against the list CoinGecko just returned (no extra call).
      if (!this.warnedCategories) {
        const known = new Set(cats.map((c) => c.id));
        const missing = CATEGORY_KEYS.filter((k) => !known.has(COINGECKO_CATEGORY_IDS[k]));
        if (missing.length > 0) this.logger.warn(`CoinGecko has no category for our keys: ${missing.join(', ')} (fix COINGECKO_CATEGORY_IDS)`);
        this.warnedCategories = true;
      }
    });
  }

  refreshCategoryMembers(): Promise<void> {
    return this.guarded('catalog-category-members', () => this.hasCategoryMembers(), async () => {
      const keysById = new Map<string, string[]>();
      for (const key of CATEGORY_KEYS) {
        const members = await this.provider.getCategoryMembers(COINGECKO_CATEGORY_IDS[key]);
        for (const id of members) keysById.set(id, [...(keysById.get(id) ?? []), key]);
      }
      await this.prisma.$transaction([
        this.prisma.coinCatalog.updateMany({ where: { coingeckoId: { notIn: [...keysById.keys()] } }, data: { categories: [] } }),
        // our key order = priority order, so categories[0] is the primary category
        ...[...keysById.entries()].map(([id, keys]) => this.prisma.coinCatalog.updateMany({ where: { coingeckoId: id }, data: { categories: CATEGORY_KEYS.filter((k) => keys.includes(k)) } })),
      ]);
    });
  }

  refreshTrending(): Promise<void> {
    return this.guarded('catalog-trending', async () => this.trending !== null, async () => {
      this.trending = (await this.provider.getTrending()).map((t) => ({ id: t.id, name: t.name }));
    });
  }

  // ---------------------------------------------------------------- test support

  /** Mock only: replaces the snapshots by the fixture, shifted so its last point is now. */
  private async loadSnapshotFixture(): Promise<void> {
    const fx = loadSnapshotFixture();
    const step = fx.stepMinutes * 60_000;
    const now = Date.now();
    const last = fx.points.length - 1;
    await this.prisma.marketSnapshot.deleteMany();
    await this.prisma.marketSnapshot.createMany({
      data: fx.points.map(([cap, vol, btc, eth, stable], i) => ({
        takenAt: new Date(now - (last - i) * step),
        totalMarketCapUsd: cap,
        totalVolumeUsd: vol,
        btcDominance: btc,
        ethDominance: eth,
        stablecoinMarketCapUsd: stable,
        marketCapChange24hPct: fx.changes24h[i],
      })),
    });
  }
}

/** Averages consecutive points into buckets so that at most `max` points remain (ascending, `t` = mean time). */
export function bucketAverage(points: GlobalHistoryPoint[], max: number): GlobalHistoryPoint[] {
  if (points.length <= max) return points;
  const size = Math.ceil(points.length / max);
  const out: GlobalHistoryPoint[] = [];
  for (let i = 0; i < points.length; i += size) {
    const b = points.slice(i, i + size);
    const stable = b.map((p) => p.stablecoinMarketCapUsd).filter((v): v is number => v !== null);
    out.push({
      t: Math.round(mean(b.map((p) => p.t))),
      totalMarketCapUsd: mean(b.map((p) => p.totalMarketCapUsd)),
      totalVolumeUsd: mean(b.map((p) => p.totalVolumeUsd)),
      btcDominance: mean(b.map((p) => p.btcDominance)),
      ethDominance: mean(b.map((p) => p.ethDominance)),
      stablecoinMarketCapUsd: stable.length > 0 ? mean(stable) : null,
    });
  }
  return out;
}
