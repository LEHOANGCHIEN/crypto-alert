import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MockSourceControl } from '../../../sources/mock-source-control';
import type { CatalogProvider, CategorySummary, CoinProfileData, GlobalData, MarketCapPoint, MarketCoin, TrendingItem } from '../../catalog.types';
import { parseCategories, parseCoinProfile, parseGlobal, parseMarketCapChart, parseMarkets, parseTrending } from '../coingecko/coingecko.parsers';

const FIXTURES = join(__dirname, 'fixtures');
const DAY_MS = 86_400_000;
/** Market caps (USD) of the coins that have a market-cap history in the mock; every other coin has none (hasMarketCapHistory = false). */
const CAP_BASE: Record<string, number> = { bitcoin: 1.3e12, ethereum: 4.2e11 };
const read = <T>(file: string): T => JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')) as T;

export type SnapshotFixture = { stepMinutes: number; points: number[][]; changes24h: number[] };
export const loadSnapshotFixture = (): SnapshotFixture => read<SnapshotFixture>('market-snapshots.json');

/**
 * Mock CoinGecko (CLAUDE.md rule 7): the fixtures hold the raw CoinGecko JSON and go through the same parsers as the
 * real provider. Page 1 = the fixture (72 coins), page 2 = empty. Throws `HTTP_503` while the source is `failing`.
 */
export class MockCatalogProvider implements CatalogProvider {
  readonly name = 'mock' as const;
  private readonly markets = read<unknown[]>('markets.json');
  private readonly members = read<Record<string, string[]>>('category-members.json');
  private readonly profiles = read<Record<string, unknown>>('coin-profiles.json');

  constructor(private readonly control: MockSourceControl) {}

  async getGlobal(): Promise<GlobalData> {
    this.control.assertWorking('catalog');
    return parseGlobal(read('global.json'));
  }

  async getMarkets(page: 1 | 2): Promise<MarketCoin[]> {
    this.control.assertWorking('catalog');
    return page === 1 ? parseMarkets(this.markets) : [];
  }

  async getCategoriesSummary(): Promise<CategorySummary[]> {
    this.control.assertWorking('catalog');
    return parseCategories(read('categories.json'));
  }

  async getCategoryMembers(categoryId: string): Promise<string[]> {
    this.control.assertWorking('catalog');
    return this.members[categoryId] ?? [];
  }

  /** Raw CoinGecko profiles of bitcoin and ethereum only; any other coin is "not found" (a mapped coin without project info). */
  async getCoinProfile(id: string): Promise<CoinProfileData | null> {
    this.control.assertWorking('catalog');
    const raw = this.profiles[id];
    return raw === undefined ? null : parseCoinProfile(raw);
  }

  /**
   * Raw market_chart shape generated for the last `days` days (daily points above 90 days, hourly below, like CoinGecko):
   * a deterministic function of the distance to now, so shown values never depend on the calendar. Coins outside CAP_BASE have none.
   */
  async getMarketCapChart(id: string, days: number): Promise<MarketCapPoint[]> {
    this.control.assertWorking('catalog');
    const base = CAP_BASE[id];
    if (base === undefined) return [];
    const step = days > 90 ? DAY_MS : DAY_MS / 24;
    const now = Date.now();
    const end = Math.floor(now / step) * step;
    const n = Math.round((days * DAY_MS) / step);
    const rows = Array.from({ length: n + 1 }, (_, i) => {
      const t = end - (n - i) * step;
      const d = (now - t) / DAY_MS;
      return [t, base * (1 + 0.08 * Math.sin(d / 6) - d * 0.0004)];
    });
    return parseMarketCapChart({ market_caps: rows });
  }

  async getTrending(): Promise<TrendingItem[]> {
    this.control.assertWorking('catalog');
    return parseTrending(read('trending.json'));
  }
}
