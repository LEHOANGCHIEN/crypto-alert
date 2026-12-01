import { Logger } from '@nestjs/common';
import { CallBudgetService } from '../../../sources/call-budget.service';
import { SourceError } from '../../../sources/source.types';
import type { CatalogProvider, CategorySummary, CoinProfileData, GlobalData, MarketCapPoint, MarketCoin, TrendingItem } from '../../catalog.types';
import { parseCategories, parseCoinProfile, parseGlobal, parseMarketCapChart, parseMarkets, parseTrending } from './coingecko.parsers';

const TIMEOUT_MS = 15_000;
const PER_PAGE = 250;

/**
 * CoinGecko Demo API (docs/DATA-SOURCES.md §1). Every HTTP call first passes the daily budget guard; without an API key
 * no call is made (`UNCONFIGURED`). The key is only sent as a header and is never logged.
 */
export class CoinGeckoProvider implements CatalogProvider {
  readonly name = 'coingecko' as const;
  private readonly logger = new Logger('CoinGecko');

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly budget: CallBudgetService,
  ) {
    if (!apiKey) this.logger.warn('COINGECKO_API_KEY is empty: the catalog source is unconfigured (no CoinGecko calls are made)');
  }

  private async get(path: string, params: Record<string, string | number> = {}): Promise<unknown> {
    if (!this.apiKey) throw new SourceError('UNCONFIGURED');
    await this.budget.consume();
    const url = new URL(`${this.baseUrl.replace(/\/$/, '')}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    let res: Response;
    try {
      res = await fetch(url, { headers: { accept: 'application/json', 'x-cg-demo-api-key': this.apiKey }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? new SourceError('TIMEOUT') : new SourceError('NETWORK');
    }
    if (!res.ok) throw new SourceError(`HTTP_${res.status}`);
    try {
      return await res.json();
    } catch {
      throw new SourceError('INVALID_RESPONSE');
    }
  }

  async getGlobal(): Promise<GlobalData> {
    return parseGlobal(await this.get('/global'));
  }

  async getMarkets(page: 1 | 2): Promise<MarketCoin[]> {
    return parseMarkets(
      await this.get('/coins/markets', { vs_currency: 'usd', order: 'market_cap_desc', per_page: PER_PAGE, page, sparkline: 'true', price_change_percentage: '24h,7d,30d,1y' }),
    );
  }

  async getCategoriesSummary(): Promise<CategorySummary[]> {
    return parseCategories(await this.get('/coins/categories'));
  }

  async getCategoryMembers(categoryId: string): Promise<string[]> {
    const coins = parseMarkets(await this.get('/coins/markets', { vs_currency: 'usd', category: categoryId, order: 'market_cap_desc', per_page: PER_PAGE, page: 1 }));
    return coins.map((c) => c.id);
  }

  async getCoinProfile(id: string): Promise<CoinProfileData | null> {
    try {
      return parseCoinProfile(
        await this.get(`/coins/${encodeURIComponent(id)}`, { localization: 'false', tickers: 'false', market_data: 'false', community_data: 'false', developer_data: 'false', sparkline: 'false' }),
      );
    } catch (e) {
      if (e instanceof SourceError && e.code === 'HTTP_404') return null; // CoinGecko does not know the coin
      throw e;
    }
  }

  async getMarketCapChart(id: string, days: number): Promise<MarketCapPoint[]> {
    return parseMarketCapChart(await this.get(`/coins/${encodeURIComponent(id)}/market_chart`, { vs_currency: 'usd', days }));
  }

  async getTrending(): Promise<TrendingItem[]> {
    return parseTrending(await this.get('/search/trending'));
  }
}
