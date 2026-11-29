import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MockSourceControl } from '../../../sources/mock-source-control';
import type { CatalogProvider, CategorySummary, GlobalData, MarketCoin, TrendingItem } from '../../catalog.types';
import { parseCategories, parseGlobal, parseMarkets, parseTrending } from '../coingecko/coingecko.parsers';

const FIXTURES = join(__dirname, 'fixtures');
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

  async getTrending(): Promise<TrendingItem[]> {
    this.control.assertWorking('catalog');
    return parseTrending(read('trending.json'));
  }
}
