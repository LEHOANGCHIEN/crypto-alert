import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { sha256 } from '../../common/sha256';
import { PrismaService } from '../../prisma/prisma.service';
import { BUDGET_EXHAUSTED } from '../sources/call-budget.service';
import { PrismaCallCounterStore, type CallCounterStore } from '../sources/call-counter.store';
import { SourceStatusRegistry } from '../sources/source-status.registry';
import { errorCode } from '../sources/source.types';
import { TestResetRegistry } from '../sources/test-reset.registry';
import { CatalogService } from './catalog.service';
import { CATALOG_PROVIDER, type CatalogProvider } from './catalog.types';

const DAY_MS = 86_400_000;
/** Phase 7c budget (docs/DATA-SOURCES.md §1.1): ≤ 25 profile calls and 20 market-chart calls per day. */
export const PROFILES_PER_DAY = 25;
/** `source_call_counters` key of the profile job: every attempt (success or failure) counts toward `PROFILES_PER_DAY`. */
export const PROFILE_COUNTER_KEY = 'coingecko:coin-profiles';
export const PROFILE_MAX_RANK = 200;
export const PROFILE_REFRESH_DAYS = 7;
export const CAP_HISTORY_COINS = 20;
export const CAP_FIRST_RUN_DAYS = 365;
export const CAP_UPDATE_DAYS = 2;
const REAL_SPACING_MS = 2_200; // CoinGecko Demo: 30 calls/min
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dayStart = (ms: number): number => Math.floor(ms / DAY_MS) * DAY_MS;

export const CAP_RANGES = ['1M', '3M', '6M', 'YTD', '1Y'] as const;
export type CapRange = (typeof CAP_RANGES)[number];

export type SymbolProfile = {
  coingeckoId: string | null;
  homepageUrl: string | null;
  sourceCodeUrl: string | null;
  explorerUrl: string | null;
  whitepaperUrl: string | null;
  description: string | null;
  descriptionVi: string | null;
  descriptionViSource: 'coingecko' | 'ai' | null;
  hashingAlgorithm: string | null;
  genesisDate: string | null;
  updatedAt: string | null;
};
export type MarketCapHistoryPoint = { t: number; marketCapUsd: number };

/**
 * Project info (`coin_profiles`) and market-cap history (`coin_market_cap_daily`) of the coins that have a Binance pair
 * (Phase 7c). Request handlers only read; the two `refresh*` methods are job bodies: they go through the budget guard
 * (inside the provider), never throw, and report to the `catalog` source status.
 */
@Injectable()
export class CoinProfileService implements OnModuleInit {
  private readonly logger = new Logger('CoinProfiles');
  /** UTC day on which a (non-404) error stopped the profile job; it resumes the next UTC day. */
  private haltedDay: string | null = null;
  /** Last failed attempt per coin: a failing coin goes to the back of the queue. */
  private readonly failedAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CATALOG_PROVIDER) private readonly provider: CatalogProvider,
    private readonly registry: SourceStatusRegistry,
    private readonly catalog: CatalogService, // also guarantees CatalogService (and its test-reset hook) initialises first
    private readonly resets: TestResetRegistry,
    @Inject(PrismaCallCounterStore) private readonly counters: CallCounterStore,
  ) {}

  onModuleInit(): void {
    // POST /test/reset (mock only): runs after the catalog reset has loaded the coins, so profiles and caps exist for the mock pairs.
    this.resets.register(async () => {
      this.haltedDay = null;
      this.failedAt.clear();
      await this.refreshProfiles();
      await this.prisma.sourceCallCounter.deleteMany({ where: { source: PROFILE_COUNTER_KEY } }); // a reset leaves no counters behind
      await this.refreshMarketCapHistory();
    });
  }

  // ---------------------------------------------------------------- reads

  async profile(symbol: string): Promise<SymbolProfile> {
    const empty: SymbolProfile = { coingeckoId: null, homepageUrl: null, sourceCodeUrl: null, explorerUrl: null, whitepaperUrl: null, description: null, descriptionVi: null, descriptionViSource: null, hashingAlgorithm: null, genesisDate: null, updatedAt: null };
    const coin = await this.catalog.coinOf(symbol);
    if (!coin) return empty;
    const p = await this.prisma.coinProfile.findUnique({ where: { coingeckoId: coin.coingeckoId } });
    if (!p) return { ...empty, coingeckoId: coin.coingeckoId };
    return {
      coingeckoId: coin.coingeckoId,
      homepageUrl: p.homepageUrl,
      sourceCodeUrl: p.sourceCodeUrl,
      explorerUrl: p.explorerUrl,
      whitepaperUrl: p.whitepaperUrl,
      description: p.description,
      ...(await this.vietnamese(p)),
      hashingAlgorithm: p.hashingAlgorithm,
      genesisDate: p.genesisDate ? p.genesisDate.toISOString().slice(0, 10) : null,
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  /** CoinGecko's Vietnamese text, else the stored AI translation of exactly the current English text (docs/AI.md §5). DB only. */
  private async vietnamese(p: { coingeckoId: string; description: string | null; descriptionVi: string | null }): Promise<Pick<SymbolProfile, 'descriptionVi' | 'descriptionViSource'>> {
    if (p.descriptionVi) return { descriptionVi: p.descriptionVi, descriptionViSource: 'coingecko' };
    const t = p.description ? await this.prisma.coinDescriptionTranslation.findUnique({ where: { coingeckoId: p.coingeckoId } }) : null;
    if (!t || t.translatedAt === null || t.sourceHash !== sha256(p.description!)) return { descriptionVi: null, descriptionViSource: null };
    return { descriptionVi: t.text, descriptionViSource: 'ai' };
  }

  /** True when the pair's coin has ≥ 2 stored daily market caps (top-20 coins after the job ran). */
  async hasMarketCapHistory(symbol: string): Promise<boolean> {
    const coin = await this.catalog.coinOf(symbol);
    if (!coin) return false;
    return (await this.prisma.coinMarketCapDaily.count({ where: { coingeckoId: coin.coingeckoId } })) >= 2;
  }

  async marketCapHistory(symbol: string, range: CapRange): Promise<MarketCapHistoryPoint[]> {
    const coin = await this.catalog.coinOf(symbol);
    if (!coin) return [];
    const now = Date.now();
    const since = range === 'YTD' ? Date.UTC(new Date(now).getUTCFullYear(), 0, 1) : dayStart(now) - { '1M': 30, '3M': 90, '6M': 180, '1Y': 365 }[range] * DAY_MS;
    const rows = await this.prisma.coinMarketCapDaily.findMany({ where: { coingeckoId: coin.coingeckoId, day: { gte: new Date(since) } }, orderBy: { day: 'asc' } });
    return rows.map((r) => ({ t: r.day.getTime(), marketCapUsd: Number(r.marketCapUsd) }));
  }

  // ---------------------------------------------------------------- staleness (boot catch-up)

  /**
   * Coins that still need a profile call today: never fetched or older than 7 days, oldest first (a coin whose last attempt failed goes
   * to the back), within today's allowance — `PROFILES_PER_DAY` minus every attempt already counted today, failures included.
   * Empty for the rest of the UTC day after a non-404 error.
   */
  async profilesDue(): Promise<{ coingeckoId: string }[]> {
    const today = new Date().toISOString().slice(0, 10);
    if (this.haltedDay === today) return [];
    const remaining = PROFILES_PER_DAY - (await this.counters.get(PROFILE_COUNTER_KEY, today));
    if (remaining <= 0) return [];
    const coins = await this.prisma.coinCatalog.findMany({
      where: { binanceSymbol: { not: null }, marketCapRank: { not: null, lte: PROFILE_MAX_RANK } },
      select: { coingeckoId: true, marketCapRank: true },
      orderBy: { marketCapRank: 'asc' },
    });
    const profiles = new Map((await this.prisma.coinProfile.findMany({ select: { coingeckoId: true, updatedAt: true } })).map((p) => [p.coingeckoId, p.updatedAt.getTime()]));
    const staleBefore = Date.now() - PROFILE_REFRESH_DAYS * DAY_MS;
    return coins
      .map((c) => ({ coingeckoId: c.coingeckoId, at: profiles.get(c.coingeckoId) ?? -Infinity, rank: c.marketCapRank! }))
      .filter((c) => c.at < staleBefore)
      .map((c) => ({ ...c, order: Math.max(c.at, this.failedAt.get(c.coingeckoId) ?? -Infinity) }))
      .sort((a, b) => a.order - b.order || a.rank - b.rank)
      .slice(0, remaining);
  }

  /** The cap history is stale when no row of yesterday exists (the newest row is older than 2 days) or there are none. */
  async capHistoryAgeMs(): Promise<number> {
    const last = await this.prisma.coinMarketCapDaily.findFirst({ orderBy: { day: 'desc' }, select: { day: true } });
    return last === null ? Infinity : Date.now() - last.day.getTime();
  }

  // ---------------------------------------------------------------- refreshes (jobs; never throw)

  private async guarded(key: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
      this.registry.success('catalog', new Date(), key);
    } catch (e) {
      const code = errorCode(e);
      if (code === 'UNCONFIGURED' || code === BUDGET_EXHAUSTED) return; // the registry already says so; no log spam
      // These jobs only add detail: the catalog still has its main cache, so a failure is "stale", never "unavailable".
      this.registry.failure('catalog', e, true, key);
      this.logger.warn(`${key} failed (${code})`);
    }
  }

  /** Job `coin-profiles`: fetches the due profiles (≤ 25 calls per UTC day); an unknown coin still writes an empty row so it is not asked again for 7 days. */
  refreshProfiles(): Promise<void> {
    return this.guarded('coin-profiles', async () => {
      const due = await this.profilesDue();
      const today = new Date().toISOString().slice(0, 10);
      for (const { coingeckoId } of due) {
        if (!(await this.counters.tryIncrement(PROFILE_COUNTER_KEY, today, PROFILES_PER_DAY))) break; // the attempt is counted before the call
        let p: Awaited<ReturnType<CatalogProvider['getCoinProfile']>>;
        try {
          p = await this.provider.getCoinProfile(coingeckoId); // null = CoinGecko does not know the coin (404)
        } catch (e) {
          this.failedAt.set(coingeckoId, Date.now());
          if (errorCode(e) !== BUDGET_EXHAUSTED) this.haltedDay = today; // stop for the rest of the UTC day
          throw e;
        }
        const data = {
          description: p?.description ?? null,
          descriptionVi: p?.descriptionVi ?? null,
          homepageUrl: p?.homepageUrl ?? null,
          sourceCodeUrl: p?.sourceCodeUrl ?? null,
          explorerUrl: p?.explorerUrl ?? null,
          whitepaperUrl: p?.whitepaperUrl ?? null,
          hashingAlgorithm: p?.hashingAlgorithm ?? null,
          genesisDate: p?.genesisDate ? new Date(`${p.genesisDate}T00:00:00.000Z`) : null,
          updatedAt: new Date(),
        };
        await this.prisma.coinProfile.upsert({ where: { coingeckoId }, create: { coingeckoId, ...data }, update: data });
        if (this.provider.name !== 'mock') await sleep(REAL_SPACING_MS);
      }
    });
  }

  /** Job `coin-market-cap-history`: top 20 coins with a Binance pair; first run 365 days, afterwards 2 days (≤ 20 calls per day). */
  refreshMarketCapHistory(): Promise<void> {
    return this.guarded('coin-market-cap-history', async () => {
      const coins = await this.prisma.coinCatalog.findMany({ where: { binanceSymbol: { not: null }, marketCapRank: { not: null } }, select: { coingeckoId: true }, orderBy: { marketCapRank: 'asc' }, take: CAP_HISTORY_COINS });
      for (const { coingeckoId } of coins) {
        const have = await this.prisma.coinMarketCapDaily.count({ where: { coingeckoId } });
        const points = await this.provider.getMarketCapChart(coingeckoId, have === 0 ? CAP_FIRST_RUN_DAYS : CAP_UPDATE_DAYS);
        const byDay = new Map<number, number>(); // the last point of a UTC day wins
        for (const p of points.sort((a, b) => a.t - b.t)) byDay.set(dayStart(p.t), p.marketCapUsd);
        await this.prisma.$transaction(
          [...byDay.entries()].map(([day, cap]) =>
            this.prisma.coinMarketCapDaily.upsert({
              where: { coingeckoId_day: { coingeckoId, day: new Date(day) } },
              create: { coingeckoId, day: new Date(day), marketCapUsd: cap },
              update: { marketCapUsd: cap },
            }),
          ),
        );
        if (this.provider.name !== 'mock') await sleep(REAL_SPACING_MS);
      }
    });
  }
}
