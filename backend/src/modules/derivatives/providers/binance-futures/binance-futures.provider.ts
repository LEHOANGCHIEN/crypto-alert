import { SourceError } from '../../../sources/source.types';
import type { DailyPoint, DerivativesProvider, ForceOrder, FuturesTicker, PremiumIndexItem } from '../../derivatives.types';
import { FUNDING_LIMIT, fundingWindowStart, parseFundingHistory, parseFuturesTickers, parseLongShortHistory, parseLongShortRatio, parseOpenInterest, parseOpenInterestHist, parsePremiumIndex } from './binance-futures.parsers';
import { ForceOrderStream } from './force-order.stream';

const TIMEOUT_MS = 10_000;

/** Binance USDⓈ-M Futures public REST + one force-order WebSocket (docs/DATA-SOURCES.md §2). No API key. */
export class BinanceFuturesProvider implements DerivativesProvider {
  readonly name = 'binance-futures' as const;
  private readonly listeners = new Set<(o: ForceOrder) => void>();
  private stream: ForceOrderStream | null = null;

  constructor(
    private readonly restBaseUrl: string,
    private readonly wsBaseUrl: string,
  ) {}

  private async get(path: string, params: Record<string, string | number> = {}): Promise<unknown> {
    const url = new URL(`${this.restBaseUrl.replace(/\/$/, '')}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    let res: Response;
    try {
      res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? new SourceError('TIMEOUT') : new SourceError('NETWORK');
    }
    // Binance blocks some regions (451) or IPs (403, 418, 429): the code is kept for /health.
    if (!res.ok) throw new SourceError(`HTTP_${res.status}`);
    try {
      return await res.json();
    } catch {
      throw new SourceError('INVALID_RESPONSE');
    }
  }

  async getPremiumIndex(): Promise<PremiumIndexItem[]> {
    return parsePremiumIndex(await this.get('/fapi/v1/premiumIndex'));
  }

  async getFuturesTickers(): Promise<FuturesTicker[]> {
    return parseFuturesTickers(await this.get('/fapi/v1/ticker/24hr'));
  }

  async getOpenInterest(symbol: string): Promise<number> {
    return parseOpenInterest(await this.get('/fapi/v1/openInterest', { symbol }));
  }

  async getLongShortRatio(symbol: string): Promise<number | null> {
    return parseLongShortRatio(await this.get('/futures/data/globalLongShortAccountRatio', { symbol, period: '5m', limit: 1 }));
  }

  async getOpenInterestHistory(symbol: string, days: number): Promise<DailyPoint[]> {
    return parseOpenInterestHist(await this.get('/futures/data/openInterestHist', { symbol, period: '1d', limit: Math.min(days, 500) }));
  }

  async getFundingHistory(symbol: string, days: number): Promise<DailyPoint[]> {
    // Funding cadence differs per contract (8h, 4h, 1h): ask by time (00:00 UTC of the oldest day), not by a count of rows.
    const startTime = fundingWindowStart(days);
    return parseFundingHistory(await this.get('/fapi/v1/fundingRate', { symbol, startTime, limit: FUNDING_LIMIT }), { windowStartMs: startTime, limit: FUNDING_LIMIT });
  }

  async getLongShortHistory(symbol: string, days: number): Promise<DailyPoint[]> {
    return parseLongShortHistory(await this.get('/futures/data/globalLongShortAccountRatio', { symbol, period: '1d', limit: Math.min(days, 500) }));
  }

  subscribeLiquidations(onOrder: (order: ForceOrder) => void): () => void {
    this.listeners.add(onOrder);
    if (!this.stream) {
      this.stream = new ForceOrderStream(this.wsBaseUrl, (o) => this.listeners.forEach((l) => l(o)));
      this.stream.start();
    }
    return () => {
      this.listeners.delete(onOrder);
      if (this.listeners.size === 0) {
        this.stream?.stop();
        this.stream = null;
      }
    };
  }
}
